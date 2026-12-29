-- El pedido de un recinto no exige cuenta: se guarda aparte y la administración lo aprueba.
-- Cuando esa persona entra con el mismo mail, ya confirmado, queda como dueña del recinto.
create table public.venue_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  kind text not null check (kind in ('boliche','sala','bar','productora','otro')),
  city text not null check (length(city) between 2 and 80),
  contact_name text not null check (length(contact_name) between 2 and 120),
  phone text not null check (length(phone) <= 40 and length(regexp_replace(phone,'\D','','g')) between 8 and 15),
  email text not null check (length(email) <= 160 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  instagram text not null default '' check (length(instagram) <= 80),
  size text not null default '' check (length(size) <= 80),
  note text not null default '' check (length(note) <= 400),
  status text not null default 'new' check (status in ('new','approved','rejected')),
  venue_id uuid references public.venues,
  created_at timestamptz not null default now()
);
create index on public.venue_leads (email);
create index on public.venue_leads (created_at);
alter table public.venue_leads enable row level security;
revoke all on public.venue_leads from anon, authenticated;
grant select on public.venue_leads to authenticated;
create policy "pedidos: solo administración" on public.venue_leads for select to authenticated using ((select private.is_admin()));

drop function public.apply_venue(jsonb);
drop function private.apply_venue(jsonb);

create function private.send_lead(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(p->>'email'));
begin
  -- topes contra el abuso: por mail y en total por hora
  perform pg_advisory_xact_lock(3);
  if (select count(*) from public.venue_leads where email = m and created_at > now() - interval '1 day') >= 3 then raise exception 'Ya recibimos tu pedido. Te vamos a escribir.'; end if;
  if (select count(*) from public.venue_leads where created_at > now() - interval '1 hour') >= 60 then raise exception 'Estamos recibiendo muchos pedidos. Probá de nuevo en un rato.'; end if;
  insert into public.venue_leads (name, kind, city, contact_name, phone, email, instagram, size, note)
  values (trim(p->>'name'), p->>'kind', trim(p->>'city'), trim(p->>'contact_name'), trim(p->>'phone'), m, coalesce(trim(p->>'instagram'),''), coalesce(p->>'size',''), coalesce(trim(p->>'note'),''));
end $$;

create function private.claim_venues(u uuid, m text) returns void language sql security definer set search_path = '' as $$
  insert into public.venue_members (venue_id, user_id, role)
  select venue_id, u, 'owner' from public.venue_leads where email = lower(m) and status = 'approved' and venue_id is not null on conflict do nothing $$;
create function private.on_confirmed() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.email_confirmed_at is not null and new.email is not null then perform private.claim_venues(new.id, new.email); end if; return new; end $$;
create trigger sumar_recintos after insert or update of email_confirmed_at, email on auth.users for each row execute function private.on_confirmed();

create function private.review_lead(l uuid, approve boolean, fee int) returns uuid language plpgsql security definer set search_path = '' as $$
declare x public.venue_leads; v uuid;
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into x from public.venue_leads where id = l and status = 'new' for update;
  if not found then raise exception 'Ese pedido ya se resolvió'; end if;
  if not approve then update public.venue_leads set status = 'rejected' where id = l; return null; end if;
  insert into public.venues (name, kind, city, status, fee_bps) values (x.name, x.kind, x.city, 'approved', coalesce(fee, 1200)) returning id into v;
  insert into public.venue_contacts values (v, x.contact_name, x.phone, x.instagram, x.size, x.note);
  update public.venue_leads set status = 'approved', venue_id = v where id = l;
  perform private.claim_venues(u.id, u.email) from auth.users u where lower(u.email) = x.email and u.email_confirmed_at is not null;
  return v;
end $$;

-- toda la cartelera en un solo pedido, sin mostrar cupos ni ventas
create function private.catalog() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'category', e.category, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'min_age', e.min_age, 'description', e.description, 'lineup', e.lineup, 'flyer_url', e.flyer_url, 'paused', e.status = 'paused',
    'venue', jsonb_build_object('id', v.id, 'name', v.name, 'city', v.city, 'area', v.area, 'fee_bps', v.fee_bps),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'note', t.note, 'price', t.price, 'state', a.state, 'few_left', a.few_left) order by t.position), '[]') from public.ticket_types t join private.availability(e.id) a on a.ticket_type_id = t.id where t.event_id = e.id)) order by e.starts_at), '[]')
  from (select * from public.events where status in ('published','paused') and first_published_at is not null and starts_at > now() - interval '6 hours' order by starts_at limit 200) e join public.venues v on v.id = e.venue_id and v.status = 'approved' $$;

create function public.send_lead(p jsonb) returns void language sql set search_path = '' as $$ select private.send_lead(p) $$;
create function public.review_lead(lead uuid, approve boolean, fee_bps int default null) returns uuid language sql set search_path = '' as $$ select private.review_lead(lead, approve, fee_bps) $$;
create function public.catalog() returns jsonb language sql stable set search_path = '' as $$ select private.catalog() $$;
revoke all on function private.send_lead(jsonb), private.claim_venues(uuid, text), private.on_confirmed(), private.review_lead(uuid, boolean, int), private.catalog(), public.send_lead(jsonb), public.review_lead(uuid, boolean, int), public.catalog() from public, anon, authenticated;
grant execute on function private.send_lead(jsonb), public.send_lead(jsonb), private.catalog(), public.catalog() to anon, authenticated;
grant execute on function private.review_lead(uuid, boolean, int), public.review_lead(uuid, boolean, int) to authenticated;
