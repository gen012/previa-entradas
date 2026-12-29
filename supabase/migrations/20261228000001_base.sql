-- Previa: cuentas, recintos, eventos, entradas y compras.
-- Los importes van en centavos. Todo lo sensible pasa por funciones del esquema private.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120),
  created_at timestamptz not null default now()
);
create table public.platform_admins (user_id uuid primary key references auth.users on delete cascade);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  kind text not null check (kind in ('boliche','sala','bar','productora','otro')),
  city text not null check (length(trim(city)) between 2 and 80),
  area text not null default '' check (length(area) <= 80),
  fee_bps int not null default 1200 check (fee_bps between 0 and 4000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
-- datos de contacto: aparte, para que nunca salgan en la página pública
create table public.venue_contacts (
  venue_id uuid primary key references public.venues on delete cascade,
  contact_name text not null check (length(trim(contact_name)) between 2 and 120),
  phone text not null check (length(regexp_replace(phone,'\D','','g')) between 8 and 15),
  instagram text not null default '' check (length(instagram) <= 80),
  size text not null default '' check (length(size) <= 80),
  note text not null default '' check (length(note) <= 400)
);
create table public.venue_members (
  venue_id uuid not null references public.venues on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner','staff','door')),
  primary key (venue_id, user_id)
);
create index on public.venue_members (user_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues,
  title text not null check (length(trim(title)) between 1 and 80),
  category text not null check (category in ('boliche','fiesta','recital','otro')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  min_age int not null default 18 check (min_age in (0,16,18)),
  description text not null default '' check (length(description) <= 2000),
  lineup text[] not null default '{}',
  flyer_url text,
  status text not null default 'draft' check (status in ('draft','review','changes','published','paused','cancelled')),
  first_published_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on public.events (venue_id);
create index on public.events (starts_at) where status = 'published';

create table public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  note text not null default '' check (length(note) <= 120),
  price bigint not null check (price between 0 and 100000000000),
  capacity int not null check (capacity between 1 and 200000),
  held int not null default 0 check (held >= 0),
  sold int not null default 0 check (sold >= 0),
  position int not null default 0,
  after_previous boolean not null default false,
  unique (event_id, position),
  constraint sin_sobreventa check (held + sold <= capacity)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events,
  buyer_id uuid not null references auth.users,
  buyer_name text not null check (length(trim(buyer_name)) between 3 and 120),
  buyer_dni text not null check (buyer_dni ~ '^\d{7,8}$'),
  status text not null check (status in ('pending','paid','expired','refund_due','refunded')),
  subtotal bigint not null check (subtotal >= 0),
  fee bigint not null check (fee >= 0),
  total bigint generated always as (subtotal + fee) stored,
  expires_at timestamptz not null,
  payment_ref text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.orders (buyer_id);
create index on public.orders (event_id);
create index on public.orders (expires_at) where status = 'pending';
create table public.order_items (
  order_id uuid not null references public.orders on delete cascade,
  ticket_type_id uuid not null references public.ticket_types,
  quantity int not null check (quantity between 1 and 6),
  unit_price bigint not null,
  unit_fee bigint not null,
  primary key (order_id, ticket_type_id)
);
create index on public.order_items (ticket_type_id);
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders,
  event_id uuid not null references public.events,
  ticket_type_id uuid not null references public.ticket_types,
  holder_id uuid not null references auth.users,
  holder_name text not null,
  code text not null unique default encode(extensions.gen_random_bytes(16),'hex'),
  status text not null default 'valid' check (status in ('valid','used','void')),
  used_at timestamptz,
  used_by uuid references auth.users
);
create index on public.tickets (holder_id);
create index on public.tickets (event_id);
create index on public.tickets (order_id);

-- quién es quién
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.platform_admins where user_id = (select auth.uid())) $$;
create function private.member_of(v uuid, roles text[]) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.venue_members where venue_id = v and user_id = (select auth.uid()) and role = any(roles)) $$;
create function private.works_event(e uuid, roles text[]) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.events x join public.venue_members m on m.venue_id = x.venue_id where x.id = e and m.user_id = (select auth.uid()) and m.role = any(roles)) $$;
create function private.event_public(e uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.events where id = e and status in ('published','paused','cancelled') and first_published_at is not null) $$;

create function private.new_user() returns trigger language plpgsql security definer set search_path = '' as
$$ begin insert into public.profiles (id) values (new.id); return new; end $$;
create trigger crear_perfil after insert on auth.users for each row execute function private.new_user();

-- alta de recinto: queda pendiente hasta que la aprueba la administración
create function private.apply_venue(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v uuid;
begin
  if u is null then raise exception 'Iniciá sesión para enviar el pedido' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 1));
  if (select count(*) from public.venue_members m join public.venues x on x.id = m.venue_id where m.user_id = u and x.status = 'pending') >= 3 then raise exception 'Ya tenés pedidos en revisión'; end if;
  insert into public.venues (name, kind, city, area) values (trim(p->>'name'), p->>'kind', trim(p->>'city'), coalesce(trim(p->>'area'),'')) returning id into v;
  insert into public.venue_contacts values (v, trim(p->>'contact_name'), trim(p->>'phone'), coalesce(trim(p->>'instagram'),''), coalesce(p->>'size',''), coalesce(trim(p->>'note'),''));
  insert into public.venue_members values (v, u, 'owner');
  return v;
end $$;
create function private.review_venue(v uuid, approve boolean, fee int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.venues set status = case when approve then 'approved' else 'rejected' end, fee_bps = coalesce(fee, fee_bps) where id = v;
  if not found then raise exception 'No existe ese recinto'; end if;
end $$;

-- el primer evento de cada recinto se revisa; los siguientes salen directo
create function private.submit_event(e uuid) returns text language plpgsql security definer set search_path = '' as $$
declare x public.events; st text;
begin
  if not private.works_event(e, '{owner,staff}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into x from public.events where id = e for update;
  if x.status not in ('draft','changes') then raise exception 'Este evento ya se envió'; end if;
  if x.starts_at <= now() then raise exception 'La fecha ya pasó'; end if;
  if (select status from public.venues where id = x.venue_id) <> 'approved' then raise exception 'El recinto todavía no está aprobado'; end if;
  if not exists (select 1 from public.ticket_types where event_id = e) then raise exception 'Agregá al menos una entrada'; end if;
  st := case when exists (select 1 from public.events where venue_id = x.venue_id and first_published_at is not null) then 'published' else 'review' end;
  update public.events set status = st, first_published_at = case when st = 'published' then now() end where id = e;
  return st;
end $$;
create function private.review_event(e uuid, approve boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.events set status = case when approve then 'published' else 'changes' end, first_published_at = case when approve then now() end where id = e and status = 'review';
  if not found then raise exception 'Ese evento no está en revisión'; end if;
end $$;
create function private.pause_event(e uuid, pause boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.works_event(e, '{owner,staff}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.events set status = case when pause then 'paused' else 'published' end where id = e and status = case when pause then 'published' else 'paused' end;
  if not found then raise exception 'No se puede cambiar el estado de este evento'; end if;
end $$;
create function private.cancel_event(e uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.works_event(e, '{owner}') or private.is_admin()) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.events set status = 'cancelled' where id = e and status <> 'cancelled';
  if not found then raise exception 'El evento ya estaba cancelado'; end if;
  -- mismo orden de bloqueo que la reserva y el pago: evento, compras, tandas
  perform 1 from public.orders where event_id = e and status in ('pending','paid') order by id for update;
  update public.ticket_types t set held = t.held - q.n from (select i.ticket_type_id, sum(i.quantity) n from public.order_items i join public.orders o on o.id = i.order_id where o.event_id = e and o.status = 'pending' group by 1) q where t.id = q.ticket_type_id;
  update public.orders set status = 'expired' where event_id = e and status = 'pending';
  update public.orders set status = 'refund_due' where event_id = e and status = 'paid';
  update public.tickets set status = 'void' where event_id = e and status <> 'void';
end $$;

create function private.release_expired(e uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  for o in select id from public.orders where status = 'pending' and expires_at <= now() and (e is null or event_id = e) order by id for update skip locked loop
    perform 1 from public.ticket_types where id in (select ticket_type_id from public.order_items where order_id = o) order by id for update;
    update public.ticket_types t set held = t.held - i.quantity from public.order_items i where i.order_id = o and t.id = i.ticket_type_id;
    update public.orders set status = 'expired' where id = o;
  end loop;
end $$;

create function private.issue(o public.orders) returns void language sql security definer set search_path = '' as $$
  insert into public.tickets (order_id, event_id, ticket_type_id, holder_id, holder_name)
  select o.id, o.event_id, i.ticket_type_id, o.buyer_id, o.buyer_name from public.order_items i, generate_series(1, i.quantity) where i.order_id = o.id $$;

-- reserva por 10 minutos. items: [{"id": "...", "qty": 2}]
create function private.reserve(e uuid, items jsonb, name text, dni text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); x public.events; bps int; t record; n int := 0; s bigint := 0; f bigint := 0; o public.orders; oid uuid := gen_random_uuid();
begin
  if u is null then raise exception 'Iniciá sesión para comprar' using errcode = '42501'; end if;
  -- compartido: muchas personas compran a la vez, pero nadie cancela el evento en el medio
  select * into x from public.events where id = e for share;
  if not found or x.status <> 'published' or x.starts_at < now() - interval '6 hours' then raise exception 'Este evento no está a la venta'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text || e::text, 2));
  perform private.release_expired(e);
  if (select count(*) from public.orders where buyer_id = u and event_id = e and status = 'pending') >= 1 then raise exception 'Ya tenés una compra sin terminar para este evento'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 6 then raise exception 'Elegí tus entradas'; end if;
  select fee_bps into bps from public.venues where id = x.venue_id;
  insert into public.orders (id, event_id, buyer_id, buyer_name, buyer_dni, status, subtotal, fee, expires_at) values (oid, e, u, trim(name), dni, 'pending', 0, 0, now() + interval '10 minutes');
  for t in select y.*, q.qty from public.ticket_types y join (select (i->>'id')::uuid id, sum((i->>'qty')::int)::int qty from jsonb_array_elements(items) i group by 1) q on q.id = y.id where y.event_id = e order by y.id for update of y loop
    if t.qty not between 1 and 6 then raise exception 'Cantidad inválida'; end if;
    if t.after_previous and exists (select 1 from public.ticket_types p where p.event_id = e and p.position < t.position and p.sold < p.capacity and p.position = (select max(position) from public.ticket_types where event_id = e and position < t.position)) then raise exception '% todavía no está a la venta', t.name; end if;
    if t.held + t.sold + t.qty > t.capacity then raise exception 'No quedan suficientes entradas de %', t.name; end if;
    update public.ticket_types set held = held + t.qty where id = t.id;
    insert into public.order_items values (oid, t.id, t.qty, t.price, round(t.price * bps / 10000.0));
    n := n + t.qty; s := s + t.qty * t.price; f := f + t.qty * round(t.price * bps / 10000.0);
  end loop;
  if n = 0 or (select count(*) from public.order_items where order_id = oid) <> (select count(distinct i->>'id') from jsonb_array_elements(items) i) then raise exception 'Esas entradas no existen'; end if;
  if n > 6 then raise exception 'Hasta 6 entradas por compra'; end if;
  update public.orders set subtotal = s, fee = f where id = oid returning * into o;
  if o.total = 0 then
    update public.ticket_types y set held = held - i.quantity, sold = sold + i.quantity from public.order_items i where i.order_id = oid and y.id = i.ticket_type_id;
    update public.orders set status = 'paid', paid_at = now() where id = oid;
    perform private.issue(o);
  end if;
  return oid;
end $$;

create function private.cancel_reservation(o uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set expires_at = now() where id = o and buyer_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Esa reserva ya no está activa'; end if;
  perform private.release_expired((select event_id from public.orders where id = o));
end $$;

-- la llama solo el servidor cuando Mercado Pago avisa. Repetir el aviso no duplica entradas.
create function private.confirm_payment(oid uuid, ref text, amount bigint) returns text language plpgsql security definer set search_path = '' as $$
declare o public.orders; e public.events; k boolean;
begin
  if coalesce(ref,'') = '' then raise exception 'Falta la referencia del pago'; end if;
  select x.* into e from public.events x join public.orders y on y.event_id = x.id where y.id = oid for share of x;
  select * into o from public.orders where id = oid for update;
  if not found then raise exception 'No existe esa compra'; end if;
  if o.payment_ref is not null then
    if o.payment_ref = ref then return o.status; end if;
    raise exception 'La compra ya tiene otro pago';
  end if;
  if o.status not in ('pending','expired') then return o.status; end if;
  if amount <> o.total then raise exception 'El importe no coincide'; end if;
  perform 1 from public.ticket_types where id in (select ticket_type_id from public.order_items where order_id = oid) order by id for update;
  if o.status = 'expired' then
    -- pagó tarde: se entrega si todavía hay lugar; si no, corresponde devolver
    select bool_and(t.held + t.sold + i.quantity <= t.capacity) into k from public.order_items i join public.ticket_types t on t.id = i.ticket_type_id where i.order_id = oid;
    if not k or e.status = 'cancelled' then update public.orders set status = 'refund_due', payment_ref = ref, paid_at = now() where id = oid; return 'refund_due'; end if;
    update public.ticket_types t set sold = sold + i.quantity from public.order_items i where i.order_id = oid and t.id = i.ticket_type_id;
  else
    update public.ticket_types t set held = held - i.quantity, sold = sold + i.quantity from public.order_items i where i.order_id = oid and t.id = i.ticket_type_id;
  end if;
  update public.orders set status = 'paid', payment_ref = ref, paid_at = now() where id = oid;
  perform private.issue(o);
  return 'paid';
end $$;

create function private.ticket_code(t uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare c text; s timestamptz;
begin
  select k.code, e.starts_at into c, s from public.tickets k join public.events e on e.id = k.event_id where k.id = t and k.holder_id = auth.uid() and k.status = 'valid';
  if c is null then raise exception 'No encontramos esa entrada'; end if;
  if s > now() + interval '6 hours' then raise exception 'El QR se activa 6 horas antes'; end if;
  return c;
end $$;
create function private.check_in(e uuid, c text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  if not private.works_event(e, '{owner,staff,door}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.tickets set status = 'used', used_at = now(), used_by = auth.uid() where code = c and event_id = e and status = 'valid' returning * into t;
  if found then return jsonb_build_object('ok', true, 'name', t.holder_name, 'type', (select name from public.ticket_types where id = t.ticket_type_id)); end if;
  select * into t from public.tickets where code = c and event_id = e;
  return jsonb_build_object('ok', false, 'why', case when not found then 'no_existe' when t.status = 'used' then 'ya_usada' else 'anulada' end, 'used_at', t.used_at);
end $$;
-- al público solo se le dice si hay, y cuántas quedan cuando son pocas
create function private.availability(e uuid) returns table (ticket_type_id uuid, state text, few_left int) language sql stable security definer set search_path = '' as $$
  with a as (select t.*, t.capacity - t.sold - t.held l, lag(t.capacity - t.sold) over (order by t.position) prev from public.ticket_types t where t.event_id = e and private.event_public(e))
  select id, case when l <= 0 then 'agotada' when after_previous and prev > 0 then 'proxima' else 'disponible' end, case when l between 1 and 30 then l end from a order by position $$;
create function private.sales(e uuid) returns table (ticket_type_id uuid, name text, capacity int, sold int, held int, gross bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.works_event(e, '{owner,staff}') or private.is_admin()) then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return query select t.id, t.name, t.capacity, t.sold, t.held, coalesce((select sum(i.quantity * i.unit_price) from public.order_items i join public.orders o on o.id = i.order_id where i.ticket_type_id = t.id and o.status = 'paid'), 0)::bigint from public.ticket_types t where t.event_id = e order by t.position;
end $$;

-- puertas de entrada para la página
create function public.apply_venue(p jsonb) returns uuid language sql set search_path = '' as $$ select private.apply_venue(p) $$;
create function public.review_venue(venue uuid, approve boolean, fee_bps int default null) returns void language sql set search_path = '' as $$ select private.review_venue(venue, approve, fee_bps) $$;
create function public.submit_event(event uuid) returns text language sql set search_path = '' as $$ select private.submit_event(event) $$;
create function public.review_event(event uuid, approve boolean) returns void language sql set search_path = '' as $$ select private.review_event(event, approve) $$;
create function public.pause_event(event uuid, pause boolean) returns void language sql set search_path = '' as $$ select private.pause_event(event, pause) $$;
create function public.cancel_event(event uuid) returns void language sql set search_path = '' as $$ select private.cancel_event(event) $$;
create function public.reserve(event uuid, items jsonb, name text, dni text) returns uuid language sql set search_path = '' as $$ select private.reserve(event, items, name, dni) $$;
create function public.cancel_reservation(order_id uuid) returns void language sql set search_path = '' as $$ select private.cancel_reservation(order_id) $$;
create function public.ticket_code(ticket uuid) returns text language sql stable set search_path = '' as $$ select private.ticket_code(ticket) $$;
create function public.check_in(event uuid, code text) returns jsonb language sql set search_path = '' as $$ select private.check_in(event, code) $$;
create function public.availability(event uuid) returns table (ticket_type_id uuid, state text, few_left int) language sql stable set search_path = '' as $$ select * from private.availability(event) $$;
create function public.sales(event uuid) returns table (ticket_type_id uuid, name text, capacity int, sold int, held int, gross bigint) language sql stable set search_path = '' as $$ select * from private.sales(event) $$;
create function public.confirm_payment(order_id uuid, ref text, amount bigint) returns text language sql set search_path = '' as $$ select private.confirm_payment(order_id, ref, amount) $$;
create function public.release_expired() returns void language sql set search_path = '' as $$ select private.release_expired(null) $$;

-- permisos: se quita todo y se da solo lo necesario
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public, private from public, anon, authenticated;
grant select on public.venues, public.events to anon, authenticated;
grant select (id, event_id, name, note, price, position, after_previous) on public.ticket_types to anon, authenticated;
grant select, update (full_name) on public.profiles to authenticated;
grant select on public.venue_contacts, public.venue_members, public.orders, public.order_items to authenticated;
grant select (id, order_id, event_id, ticket_type_id, holder_id, holder_name, status, used_at) on public.tickets to authenticated;
grant insert (venue_id, title, category, starts_at, ends_at, min_age, description, lineup, flyer_url), update (title, category, starts_at, ends_at, min_age, description, lineup, flyer_url), delete on public.events to authenticated;
grant insert (event_id, name, note, price, capacity, position, after_previous), update (name, note, price, capacity, position, after_previous), delete on public.ticket_types to authenticated;
grant execute on function private.is_admin(), private.member_of(uuid, text[]), private.works_event(uuid, text[]), private.event_public(uuid), private.availability(uuid), public.availability(uuid) to anon, authenticated;
grant execute on function private.apply_venue(jsonb), private.review_venue(uuid, boolean, int), private.submit_event(uuid), private.review_event(uuid, boolean), private.pause_event(uuid, boolean), private.cancel_event(uuid), private.reserve(uuid, jsonb, text, text), private.cancel_reservation(uuid), private.ticket_code(uuid), private.check_in(uuid, text), private.sales(uuid),
  public.apply_venue(jsonb), public.review_venue(uuid, boolean, int), public.submit_event(uuid), public.review_event(uuid, boolean), public.pause_event(uuid, boolean), public.cancel_event(uuid), public.reserve(uuid, jsonb, text, text), public.cancel_reservation(uuid), public.ticket_code(uuid), public.check_in(uuid, text), public.sales(uuid) to authenticated;
grant execute on function private.confirm_payment(uuid, text, bigint), public.confirm_payment(uuid, text, bigint), private.release_expired(uuid), public.release_expired() to service_role;

alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.venues enable row level security;
alter table public.venue_contacts enable row level security;
alter table public.venue_members enable row level security;
alter table public.events enable row level security;
alter table public.ticket_types enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.tickets enable row level security;

create policy "cada uno ve su perfil" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "cada uno edita su perfil" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "recintos aprobados o propios" on public.venues for select to anon, authenticated using (status = 'approved' or private.member_of(id, '{owner,staff,door}') or (select private.is_admin()));
create policy "contacto: dueño y administración" on public.venue_contacts for select to authenticated using (private.member_of(venue_id, '{owner}') or (select private.is_admin()));
create policy "equipo del recinto" on public.venue_members for select to authenticated using (user_id = (select auth.uid()) or private.member_of(venue_id, '{owner}') or (select private.is_admin()));
create policy "eventos publicados o propios" on public.events for select to anon, authenticated using ((status in ('published','paused','cancelled') and first_published_at is not null) or private.member_of(venue_id, '{owner,staff,door}') or (select private.is_admin()));
create policy "el recinto crea eventos" on public.events for insert to authenticated with check (private.member_of(venue_id, '{owner,staff}'));
create policy "el recinto edita eventos" on public.events for update to authenticated using (private.member_of(venue_id, '{owner,staff}') and status <> 'cancelled') with check (private.member_of(venue_id, '{owner,staff}'));
create policy "borra solo borradores" on public.events for delete to authenticated using (private.member_of(venue_id, '{owner,staff}') and status in ('draft','changes'));
create policy "tandas visibles" on public.ticket_types for select to anon, authenticated using (private.event_public(event_id) or private.works_event(event_id, '{owner,staff,door}') or (select private.is_admin()));
create policy "el recinto crea tandas" on public.ticket_types for insert to authenticated with check (private.works_event(event_id, '{owner,staff}'));
create policy "el recinto edita tandas" on public.ticket_types for update to authenticated using (private.works_event(event_id, '{owner,staff}')) with check (private.works_event(event_id, '{owner,staff}'));
create policy "borra tandas sin ventas" on public.ticket_types for delete to authenticated using (private.works_event(event_id, '{owner,staff}') and sold = 0 and held = 0);
create policy "compras propias o del recinto" on public.orders for select to authenticated using (buyer_id = (select auth.uid()) or (status <> 'pending' and private.works_event(event_id, '{owner,staff}')) or (select private.is_admin()));
create policy "detalle de compras visibles" on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id));
create policy "entradas propias o del recinto" on public.tickets for select to authenticated using (holder_id = (select auth.uid()) or private.works_event(event_id, '{owner,staff,door}') or (select private.is_admin()));
