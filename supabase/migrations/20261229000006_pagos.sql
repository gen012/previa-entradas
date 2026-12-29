-- Pagos con Mercado Pago. Lo que mueve dinero o emite entradas lo llama solo el servidor (service_role).
create function private.owns_venue(v uuid) returns uuid language plpgsql stable security definer set search_path = '' as $$
begin if not private.member_of(v, '{owner}') then raise exception 'Sin permiso' using errcode = '42501'; end if; return auth.uid(); end $$;
-- mientras haya ventas de fechas que no pasaron o devoluciones pendientes, la cuenta no se cambia: de ahí sale la devolución
create function private.mp_busy(v uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders o join public.events e on e.id = o.event_id where e.venue_id = v and o.total > 0 and (o.status = 'refund_due' or (o.status = 'paid' and e.ends_at > now() - interval '10 days') or (o.status = 'pending' and o.expires_at > now()))) $$;
create function private.mp_disconnect(v uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.owns_venue(v);
  if private.mp_busy(v) then raise exception 'Tenés ventas activas o devoluciones pendientes. Escribinos para cambiar la cuenta.'; end if;
  delete from private.mp_accounts where venue_id = v;
end $$;
create function private.mp_save_state(v uuid, u uuid, s text, ver text) returns void language sql security definer set search_path = '' as $$
  delete from private.mp_states where created_at < now() - interval '15 minutes' or (venue_id = v and user_id = u); insert into private.mp_states (state, venue_id, user_id, verifier) values (s, v, u, ver) $$;
-- sirve una sola vez, por 10 minutos, y solo si quien empezó sigue siendo dueño
create function private.mp_take_state(s text) returns jsonb language sql security definer set search_path = '' as $$
  with d as (delete from private.mp_states where state = s returning *) select jsonb_build_object('venue', d.venue_id, 'verifier', d.verifier) from d where d.created_at > now() - interval '10 minutes' and exists (select 1 from public.venue_members m where m.venue_id = d.venue_id and m.user_id = d.user_id and m.role = 'owner') $$;
create function private.mp_save_account(v uuid, mp text, tok text, ref text, exp timestamptz) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.mp_accounts where venue_id = v and mp_user <> mp) and private.mp_busy(v) then raise exception 'Tenés ventas activas con otra cuenta'; end if;
  insert into private.mp_accounts (venue_id, mp_user, token, refresh, expires_at) values (v, mp, tok, ref, exp) on conflict (venue_id) do update set mp_user = excluded.mp_user, token = excluded.token, refresh = excluded.refresh, expires_at = excluded.expires_at;
end $$;

-- la cuenta queda anotada en la compra: si el recinto cambia de cuenta, las devoluciones siguen saliendo de donde se cobró
alter table public.orders add mp_user text, add refunded_at timestamptz;
revoke select on public.orders from authenticated;
grant select (id, event_id, buyer_id, buyer_name, buyer_dni, status, subtotal, fee, total, expires_at, paid_at, created_at) on public.orders to authenticated;

-- todo lo que el servidor necesita para cobrar o devolver una compra
create function private.mp_order(o uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'buyer', x.buyer_id, 'status', x.status, 'total', x.total, 'fee', x.fee, 'expires_at', x.expires_at, 'payment_ref', x.payment_ref, 'title', e.title, 'venue', e.venue_id, 'mp_user', x.mp_user, 'created_at', x.created_at,
    'account', (select jsonb_build_object('mp_user', a.mp_user, 'token', a.token, 'refresh', a.refresh, 'expires_at', a.expires_at) from private.mp_accounts a where a.venue_id = e.venue_id),
    'items', (select jsonb_agg(jsonb_build_object('name', t.name, 'qty', i.quantity, 'unit', i.unit_price + i.unit_fee)) from public.order_items i join public.ticket_types t on t.id = i.ticket_type_id where i.order_id = x.id))
  from public.orders x join public.events e on e.id = x.event_id where x.id = o $$;
create function private.mp_begin(o uuid, mp text) returns void language plpgsql security definer set search_path = '' as $$
begin update public.orders set mp_user = mp where id = o and status = 'pending' and expires_at > now() and (mp_user is null or mp_user = mp); if not found then raise exception 'La reserva venció. Elegí las entradas de nuevo.'; end if; end $$;
create function private.mp_due(e uuid, o uuid) returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.orders where status = 'refund_due' and payment_ref is not null and (id = o or event_id = e or (o is null and e is null)) order by paid_at limit 40 $$;
create function private.mp_refunded(o uuid) returns void language sql security definer set search_path = '' as $$ update public.orders set status = 'refunded', refunded_at = now() where id = o and status = 'refund_due' $$;

-- anula las entradas y libera los lugares. Uso interno
create function private.void_order(o uuid, st text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.ticket_types where id in (select ticket_type_id from public.order_items where order_id = o) order by id for update;
  update public.ticket_types t set sold = t.sold - i.quantity from public.order_items i where i.order_id = o and t.id = i.ticket_type_id;
  update public.tickets set status = 'void' where order_id = o and status <> 'void';
  update public.orders set status = st, refunded_at = case when st = 'refunded' then now() end where id = o;
end $$;
-- arrepentimiento: 10 días corridos desde la compra y hasta 24 horas antes del evento
create function private.request_refund(o uuid) returns text language plpgsql security definer set search_path = '' as $$
declare x public.orders; e public.events; st text;
begin
  select v.* into e from public.events v join public.orders y on y.event_id = v.id where y.id = o and y.buyer_id = auth.uid() for share of v;
  if not found then raise exception 'No encontramos esa compra'; end if;
  select * into x from public.orders where id = o for update;
  if x.status <> 'paid' then raise exception 'Esa compra ya no está activa'; end if;
  if x.paid_at < now() - interval '10 days' then raise exception 'Pasaron más de 10 días desde la compra'; end if;
  if e.starts_at < now() + interval '24 hours' then raise exception 'Falta menos de un día para el evento'; end if;
  if exists (select 1 from public.tickets where order_id = o and status = 'used') then raise exception 'Una de las entradas ya se usó'; end if;
  st := case when x.total = 0 then 'refunded' else 'refund_due' end; perform private.void_order(o, st); return st;
end $$;
-- Mercado Pago avisa que un pago ya acreditado se devolvió o se desconoció
create function private.payment_reversed(o uuid, ref text) returns void language plpgsql security definer set search_path = '' as $$
declare x public.orders;
begin
  perform 1 from public.events where id = (select event_id from public.orders where id = o) for share;
  select * into x from public.orders where id = o for update;
  if x.payment_ref is distinct from ref then return; end if;
  if x.status = 'paid' then perform private.void_order(o, 'refunded'); elsif x.status = 'refund_due' then perform private.mp_refunded(o); end if;
end $$;

create function private.my_orders() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Iniciá sesión' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'status', case when o.status = 'pending' and o.expires_at <= now() then 'expired' else o.status end, 'total', o.total, 'expires_at', o.expires_at, 'paid_at', o.paid_at,
    'can_refund', o.status = 'paid' and o.paid_at > now() - interval '10 days' and e.starts_at > now() + interval '24 hours' and not exists (select 1 from public.tickets where order_id = o.id and status = 'used'),
    'event', jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'flyer_url', e.flyer_url, 'status', e.status, 'place', case when e.place <> '' then e.place else v.name end, 'address', case when e.place <> '' then e.address else v.address end, 'city', case when e.place <> '' and e.city <> '' then e.city else v.city end),
    'items', (select jsonb_agg(jsonb_build_object('name', t.name, 'qty', i.quantity) order by t.position) from public.order_items i join public.ticket_types t on t.id = i.ticket_type_id where i.order_id = o.id),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'type', t.name, 'name', k.holder_name, 'status', k.status) order by t.position, k.id) from public.tickets k join public.ticket_types t on t.id = k.ticket_type_id where k.order_id = o.id and k.holder_id = auth.uid()), '[]')) order by o.created_at desc)
    from (select * from public.orders where buyer_id = auth.uid() and (status <> 'expired' or created_at > now() - interval '1 day') order by created_at desc limit 100) o join public.events e on e.id = o.event_id join public.venues v on v.id = e.venue_id), '[]');
end $$;

create or replace function private.catalog() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'category', e.category, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'min_age', e.min_age, 'description', e.description, 'lineup', e.lineup, 'flyer_url', e.flyer_url, 'paused', e.status = 'paused', 'selling', e.status = 'published' and private.selling(e.id), 'place', e.place, 'address', e.address, 'city', e.city,
    'venue', jsonb_build_object('id', v.id, 'name', v.name, 'city', v.city, 'area', v.area, 'address', v.address, 'fee_bps', v.fee_bps),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'note', t.note, 'price', t.price, 'state', a.state, 'few_left', a.few_left) order by t.position), '[]') from public.ticket_types t join private.availability(e.id) a on a.ticket_type_id = t.id where t.event_id = e.id)) order by e.starts_at), '[]')
  from (select * from public.events where status in ('published','paused') and first_published_at is not null and starts_at > now() - interval '6 hours' order by starts_at limit 200) e join public.venues v on v.id = e.venue_id and v.status = 'approved' $$;
create function private.sales_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object('selling', (select selling from private.settings where one), 'paying', (select count(*) from private.mp_accounts), 'refund_due', (select count(*) from public.orders where status = 'refund_due' and payment_ref is not null));
end $$;

create function public.owns_venue(venue uuid) returns uuid language sql stable set search_path = '' as $$ select private.owns_venue(venue) $$;
create function public.mp_disconnect(venue uuid) returns void language sql set search_path = '' as $$ select private.mp_disconnect(venue) $$;
create function public.request_refund(order_id uuid) returns text language sql set search_path = '' as $$ select private.request_refund(order_id) $$;
create function public.my_orders() returns jsonb language sql stable set search_path = '' as $$ select private.my_orders() $$;
create function public.sales_state() returns jsonb language sql stable set search_path = '' as $$ select private.sales_state() $$;
create function public.mp_save_state(venue uuid, usr uuid, state text, verifier text) returns void language sql set search_path = '' as $$ select private.mp_save_state(venue, usr, state, verifier) $$;
create function public.mp_take_state(state text) returns jsonb language sql set search_path = '' as $$ select private.mp_take_state(state) $$;
create function public.mp_save_account(venue uuid, mp_user text, token text, refresh text, expires_at timestamptz) returns void language sql set search_path = '' as $$ select private.mp_save_account(venue, mp_user, token, refresh, expires_at) $$;
create function public.mp_order(order_id uuid) returns jsonb language sql stable set search_path = '' as $$ select private.mp_order(order_id) $$;
create function public.mp_begin(order_id uuid, mp_user text) returns void language sql set search_path = '' as $$ select private.mp_begin(order_id, mp_user) $$;
create function public.mp_due(event uuid default null, order_id uuid default null) returns setof uuid language sql stable set search_path = '' as $$ select private.mp_due(event, order_id) $$;
create function public.mp_refunded(order_id uuid) returns void language sql set search_path = '' as $$ select private.mp_refunded(order_id) $$;
create function public.payment_reversed(order_id uuid, ref text) returns void language sql set search_path = '' as $$ select private.payment_reversed(order_id, ref) $$;

do $$ declare f record; r text; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proname in ('owns_venue','mp_disconnect','request_refund','my_orders','sales_state','mp_save_state','mp_take_state','mp_save_account','mp_order','mp_begin','mp_due','mp_refunded','payment_reversed','void_order','mp_busy') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    r := case when f.n in ('owns_venue','mp_disconnect','request_refund','my_orders','sales_state') then 'authenticated' when f.n not in ('void_order','mp_busy') then 'service_role' end;
    if r is not null then execute format('grant execute on function %s to %I', f.s, r); end if;
  end loop;
end $$;

-- en Supabase, libera cada minuto las reservas vencidas
do $$ begin if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
  create extension if not exists pg_cron; perform cron.schedule('liberar-reservas', '* * * * *', 'select private.release_expired(null)'); end if; end $$;
