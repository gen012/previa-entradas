-- Doble verificación: ser administrador exige además haber ingresado el código de la app (aal2)
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((select auth.jwt()->>'aal'), '') = 'aal2' and exists (select 1 from public.platform_admins where user_id = (select auth.uid())) $$;

-- registro de cambios sensibles: quién, cuándo y qué. No se lee ni se borra desde la página
create table private.audit (id bigint generated always as identity primary key, at timestamptz not null default now(), who uuid, what text not null, row_id text, detail jsonb);
create function private.log_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end; d jsonb;
begin
  select jsonb_object_agg(k, jsonb_build_array(o->k, n->k)) into d from unnest(tg_argv) k where o->k is distinct from n->k;
  if d is not null then insert into private.audit (who, what, row_id, detail) values (auth.uid(), tg_table_name || ' ' || lower(tg_op), coalesce(n->>'id', o->>'id', n->>'venue_id', o->>'venue_id'), d); end if;
  return null;
end $$;
revoke all on function private.log_change() from public, anon, authenticated;
create trigger registro after insert or update or delete on public.venues for each row execute function private.log_change('status', 'fee_bps', 'address');
create trigger registro after update or delete on public.events for each row execute function private.log_change('status', 'starts_at', 'title');
create trigger registro after insert or update or delete on public.venue_members for each row execute function private.log_change('user_id', 'role');
create trigger registro after insert or update or delete on public.platform_admins for each row execute function private.log_change('user_id');
create trigger registro after update on public.venue_leads for each row execute function private.log_change('status');
create trigger registro after update of price on public.ticket_types for each row execute function private.log_change('price');

-- la página pregunta si la cuenta es de administración y si ya pasó la segunda verificación
create or replace function private.my_panel() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Iniciá sesión' using errcode = '42501'; end if;
  return jsonb_build_object('email', (select email from auth.users where id = auth.uid()), 'admin', exists (select 1 from public.platform_admins where user_id = auth.uid()), 'mfa', private.is_admin(), 'venues', coalesce((
    select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'kind', v.kind, 'city', v.city, 'area', v.area, 'address', v.address, 'fee_bps', v.fee_bps, 'role', m.role, 'pays', private.pays(v.id),
      'needs_review', not exists (select 1 from public.events where venue_id = v.id and first_published_at is not null),
      'events', coalesce((select jsonb_agg(private.event_json(q) order by q.starts_at desc) from (select x.* from public.events x where x.venue_id = v.id order by x.starts_at desc limit 200) q), '[]')) order by v.name)
    from public.venue_members m join public.venues v on v.id = m.venue_id where m.user_id = auth.uid() and m.role in ('owner','staff') and v.status = 'approved'), '[]'));
end $$;

-- interruptor general de la venta: arranca apagado y lo prende solo la administración
create table private.settings (one boolean primary key default true check (one), selling boolean not null default false);
insert into private.settings default values;
create trigger registro after update on private.settings for each row execute function private.log_change('selling');
create function private.set_selling(open boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update private.settings set selling = coalesce(open, false) where one;
end $$;

-- cuentas de Mercado Pago de los recintos. Los accesos llegan ya cifrados: la clave no está en la base
create table private.mp_accounts (venue_id uuid primary key references public.venues on delete cascade, mp_user text not null, token text not null, refresh text not null, expires_at timestamptz not null, connected_at timestamptz not null default now());
create table private.mp_states (state text primary key, venue_id uuid not null references public.venues on delete cascade, user_id uuid not null references auth.users on delete cascade, verifier text not null, created_at timestamptz not null default now());
create trigger registro after insert or update or delete on private.mp_accounts for each row execute function private.log_change('mp_user');
create function private.pays(v uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.mp_accounts where venue_id = v) $$;
create function private.selling(e uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select (select selling from private.settings where one) and (private.pays(x.venue_id) or not exists (select 1 from public.ticket_types where event_id = e and price > 0)) from public.events x where x.id = e $$;

-- frenos al reservar: venta abierta, y nadie bloquea lugares repitiendo reservas que no paga
create function private.order_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.selling(new.event_id) then raise exception 'La venta de este evento todavía no abrió'; end if;
  if (select count(*) from public.orders where buyer_id = new.buyer_id and status in ('pending','expired') and created_at > now() - interval '1 hour') >= 8 then raise exception 'Hiciste muchas reservas sin terminar. Probá de nuevo en una hora.'; end if;
  return new;
end $$;
create trigger frenos before insert on public.orders for each row execute function private.order_guard();

create function public.set_selling(open boolean) returns void language sql set search_path = '' as $$ select private.set_selling(open) $$;
revoke all on function private.set_selling(boolean), public.set_selling(boolean), private.pays(uuid), private.selling(uuid), private.order_guard() from public, anon, authenticated;
grant execute on function private.set_selling(boolean), public.set_selling(boolean) to authenticated;
revoke all on private.audit, private.settings, private.mp_accounts, private.mp_states from public, anon, authenticated;
