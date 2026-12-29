-- Paneles reales: dirección del lugar, carga de eventos en un solo paso, revisión con comentario y resúmenes.
alter table public.venues add address text not null default '' check (length(address) <= 120);
alter table public.venue_leads add address text not null default '' check (length(address) <= 120);
-- una productora hace cada fecha en un lugar distinto: si están vacíos, vale el lugar del recinto
alter table public.events add place text not null default '' check (length(place) <= 80), add address text not null default '' check (length(address) <= 120),
  add city text not null default '' check (length(city) <= 80), add review_note text not null default '' check (length(review_note) <= 400);

-- la carga pasa solo por save_event, que controla todo junto; se conserva borrar borradores
revoke insert, update on public.events, public.ticket_types from authenticated;
revoke insert (venue_id, title, category, starts_at, ends_at, min_age, description, lineup, flyer_url), update (title, category, starts_at, ends_at, min_age, description, lineup, flyer_url) on public.events from authenticated;
revoke insert (event_id, name, note, price, capacity, position, after_previous), update (name, note, price, capacity, position, after_previous), delete on public.ticket_types from authenticated;
-- el comentario de la revisión es entre la administración y el recinto
revoke select on public.events from anon, authenticated;
grant select (id, venue_id, title, category, starts_at, ends_at, min_age, description, lineup, flyer_url, status, first_published_at, created_at, place, address, city) on public.events to anon, authenticated;

create or replace function private.send_lead(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m text := lower(trim(p->>'email'));
begin
  perform pg_advisory_xact_lock(3);
  if (select count(*) from public.venue_leads where email = m and created_at > now() - interval '1 day') >= 3 then raise exception 'Ya recibimos tu pedido. Te vamos a escribir.'; end if;
  if (select count(*) from public.venue_leads where created_at > now() - interval '1 hour') >= 60 then raise exception 'Estamos recibiendo muchos pedidos. Probá de nuevo en un rato.'; end if;
  insert into public.venue_leads (name, kind, city, address, contact_name, phone, email, instagram, size, note)
  values (trim(p->>'name'), p->>'kind', trim(p->>'city'), coalesce(trim(p->>'address'),''), trim(p->>'contact_name'), trim(p->>'phone'), m, coalesce(trim(p->>'instagram'),''), coalesce(p->>'size',''), coalesce(trim(p->>'note'),''));
end $$;
create or replace function private.review_lead(l uuid, approve boolean, fee int) returns uuid language plpgsql security definer set search_path = '' as $$
declare x public.venue_leads; v uuid;
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into x from public.venue_leads where id = l and status = 'new' for update;
  if not found then raise exception 'Ese pedido ya se resolvió'; end if;
  if not approve then update public.venue_leads set status = 'rejected' where id = l; return null; end if;
  insert into public.venues (name, kind, city, address, status, fee_bps) values (x.name, x.kind, x.city, x.address, 'approved', coalesce(fee, 1200)) returning id into v;
  insert into public.venue_contacts values (v, x.contact_name, x.phone, x.instagram, x.size, x.note);
  update public.venue_leads set status = 'approved', venue_id = v where id = l;
  perform private.claim_venues(u.id, u.email) from auth.users u where lower(u.email) = x.email and u.email_confirmed_at is not null;
  return v;
end $$;

-- crea o edita un evento con todas sus entradas, o no cambia nada
create function private.save_event(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid := nullif(p->>'id','')::uuid; v uuid; x public.events; a timestamptz := (p->>'starts_at')::timestamptz; b timestamptz := (p->>'ends_at')::timestamptz; k jsonb; t public.ticket_types; i int := 0; busy boolean; ids uuid[];
  pl text := coalesce(trim(p->>'place'),''); ad text := coalesce(trim(p->>'address'),''); ci text := coalesce(trim(p->>'city'),''); f text := nullif(p->>'flyer_url',''); lu text[];
begin
  if e is null then v := (p->>'venue_id')::uuid; else select venue_id into v from public.events where id = e; end if;
  if v is null or not private.member_of(v, '{owner,staff}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if (select status from public.venues where id = v) <> 'approved' then raise exception 'El recinto todavía no está aprobado'; end if;
  if jsonb_typeof(p->'tickets') is distinct from 'array' or jsonb_array_length(p->'tickets') not between 1 and 20 then raise exception 'Cargá entre 1 y 20 tipos de entrada'; end if;
  if a is null or b is null or a <= now() then raise exception 'Elegí una fecha y hora que todavía no pasaron'; end if;
  if b <= a or b > a + interval '4 days' then raise exception 'Revisá a qué hora termina'; end if;
  if a > now() + interval '2 years' then raise exception 'La fecha está demasiado lejos'; end if;
  if (pl <> '') <> (ad <> '') then raise exception 'Completá el lugar y su dirección'; end if;
  -- solo imágenes subidas por este recinto
  if f is not null and f !~ ('^' || v::text || '/[0-9a-f-]{36}\.jpg$') then raise exception 'Volvé a subir el flyer'; end if;
  select coalesce(array_agg(left(trim(l), 80)), '{}') into lu from (select l from jsonb_array_elements_text(coalesce(p->'lineup','[]')) l where trim(l) <> '' limit 40) q;
  if e is null then
    if (select count(*) from public.events where venue_id = v and status in ('draft','changes','review')) >= 40 then raise exception 'Tenés demasiados borradores. Borrá alguno para seguir.'; end if;
    insert into public.events (venue_id, title, category, starts_at, ends_at, min_age, description, lineup, flyer_url, place, address, city)
    values (v, trim(p->>'title'), p->>'category', a, b, (p->>'min_age')::int, coalesce(trim(p->>'description'),''), lu, f, pl, ad, ci) returning id into e;
  else
    -- espera a las compras en curso, que bloquean el evento en modo compartido
    select * into x from public.events where id = e for update;
    if x.status = 'cancelled' then raise exception 'El evento está cancelado'; end if;
    if x.starts_at <= now() then raise exception 'El evento ya empezó'; end if;
    perform 1 from public.ticket_types where event_id = e order by id for update;
    select coalesce(sum(sold + held), 0) > 0 into busy from public.ticket_types where event_id = e;
    if busy and (x.starts_at, x.place, x.address, x.city) is distinct from (a, pl, ad, ci) then raise exception 'Ya hay entradas vendidas: para cambiar la fecha o el lugar, escribinos y lo resolvemos con quienes compraron'; end if;
    update public.events set title = trim(p->>'title'), category = p->>'category', starts_at = a, ends_at = b, min_age = (p->>'min_age')::int, description = coalesce(trim(p->>'description'),''), lineup = lu, flyer_url = f, place = pl, address = ad, city = ci where id = e;
  end if;
  select coalesce(array_agg((j->>'id')::uuid) filter (where coalesce(j->>'id','') <> ''), '{}') into ids from jsonb_array_elements(p->'tickets') j;
  if (select count(*) from public.ticket_types where event_id = e and id = any(ids)) <> cardinality(ids) then raise exception 'Esas entradas no son de este evento'; end if;
  for t in select * from public.ticket_types where event_id = e and id <> all(ids) loop
    if exists (select 1 from public.order_items where ticket_type_id = t.id) then raise exception 'No se puede quitar %: ya tuvo compras', t.name; end if;
    delete from public.ticket_types where id = t.id;
  end loop;
  update public.ticket_types set position = position + 1000 where event_id = e;
  for k in select value from jsonb_array_elements(p->'tickets') loop
    if coalesce(k->>'id','') <> '' then
      select * into t from public.ticket_types where id = (k->>'id')::uuid;
      if (k->>'capacity')::int < t.sold + t.held then raise exception 'De % ya se vendieron %: la cantidad no puede ser menor', t.name, t.sold + t.held; end if;
      update public.ticket_types set name = trim(k->>'name'), note = coalesce(trim(k->>'note'),''), price = (k->>'price')::bigint, capacity = (k->>'capacity')::int, position = i, after_previous = i > 0 and coalesce((k->>'after')::boolean, false) where id = t.id;
    else
      insert into public.ticket_types (event_id, name, note, price, capacity, position, after_previous) values (e, trim(k->>'name'), coalesce(trim(k->>'note'),''), (k->>'price')::bigint, (k->>'capacity')::int, i, i > 0 and coalesce((k->>'after')::boolean, false));
    end if;
    i := i + 1;
  end loop;
  return e;
end $$;

create or replace function private.submit_event(e uuid) returns text language plpgsql security definer set search_path = '' as $$
declare x public.events; w public.venues; st text;
begin
  if not private.works_event(e, '{owner,staff}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into x from public.events where id = e for update;
  select * into w from public.venues where id = x.venue_id;
  if x.status not in ('draft','changes') then raise exception 'Este evento ya se envió'; end if;
  if x.starts_at <= now() then raise exception 'La fecha ya pasó'; end if;
  if w.status <> 'approved' then raise exception 'El recinto todavía no está aprobado'; end if;
  if not exists (select 1 from public.ticket_types where event_id = e) then raise exception 'Agregá al menos una entrada'; end if;
  if x.address = '' and w.address = '' then raise exception 'Falta la dirección del lugar'; end if;
  st := case when exists (select 1 from public.events where venue_id = x.venue_id and first_published_at is not null) then 'published' else 'review' end;
  update public.events set status = st, review_note = '', first_published_at = case when st = 'published' then now() end where id = e;
  return st;
end $$;

drop function public.review_event(uuid, boolean); drop function private.review_event(uuid, boolean);
create function private.review_event(e uuid, approve boolean, comment text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if not approve and coalesce(trim(comment),'') = '' then raise exception 'Escribí qué hay que cambiar'; end if;
  if approve and (select starts_at from public.events where id = e) <= now() then raise exception 'La fecha ya pasó'; end if;
  update public.events set status = case when approve then 'published' else 'changes' end, first_published_at = case when approve then now() end, review_note = case when approve then '' else left(trim(comment), 400) end where id = e and status = 'review';
  if not found then raise exception 'Ese evento no está en revisión'; end if;
end $$;

create function private.save_address(v uuid, addr text, zone text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.member_of(v, '{owner}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if length(trim(addr)) < 4 then raise exception 'Escribí la calle y el número'; end if;
  update public.venues set address = trim(addr), area = coalesce(trim(zone),'') where id = v;
end $$;
-- el cargo nuevo vale para las compras siguientes: cada compra guarda el suyo
create function private.set_fee(v uuid, bps int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if bps is null or bps not between 0 and 4000 then raise exception 'El cargo va de 0 a 40%%'; end if;
  update public.venues set fee_bps = bps where id = v and status = 'approved';
  if not found then raise exception 'No existe ese recinto'; end if;
end $$;

-- un evento con sus entradas y ventas. Uso interno: quien la llama controla el permiso
create function private.event_json(e public.events) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'venue_id', e.venue_id, 'title', e.title, 'category', e.category, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'min_age', e.min_age, 'description', e.description, 'lineup', e.lineup, 'flyer_url', e.flyer_url, 'place', e.place, 'address', e.address, 'city', e.city, 'status', e.status, 'review_note', e.review_note,
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'note', t.note, 'price', t.price, 'capacity', t.capacity, 'sold', t.sold, 'held', t.held, 'after', t.after_previous,
      'gross', coalesce((select sum(i.quantity * i.unit_price) from public.order_items i join public.orders o on o.id = i.order_id where i.ticket_type_id = t.id and o.status = 'paid'), 0)) order by t.position) from public.ticket_types t where t.event_id = e.id), '[]')) $$;
create function private.my_panel() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Iniciá sesión' using errcode = '42501'; end if;
  return jsonb_build_object('email', (select email from auth.users where id = auth.uid()), 'admin', private.is_admin(), 'venues', coalesce((
    select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'kind', v.kind, 'city', v.city, 'area', v.area, 'address', v.address, 'fee_bps', v.fee_bps, 'role', m.role,
      'needs_review', not exists (select 1 from public.events where venue_id = v.id and first_published_at is not null),
      'events', coalesce((select jsonb_agg(private.event_json(q) order by q.starts_at desc) from (select x.* from public.events x where x.venue_id = v.id order by x.starts_at desc limit 200) q), '[]')) order by v.name)
    from public.venue_members m join public.venues v on v.id = m.venue_id where m.user_id = auth.uid() and m.role in ('owner','staff') and v.status = 'approved'), '[]'));
end $$;
create function private.event_buyers(e uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.works_event(e, '{owner,staff}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.holder_name, 'dni', q.buyer_dni, 'type', q.name, 'status', q.status, 'used_at', q.used_at)) from (
    select k.id, k.holder_name, o.buyer_dni, t.name, k.status, k.used_at from public.tickets k join public.orders o on o.id = k.order_id join public.ticket_types t on t.id = k.ticket_type_id where k.event_id = e order by k.holder_name, k.id limit 5000) q), '[]');
end $$;
create function private.admin_panel() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  return jsonb_build_object(
    'leads', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'kind', l.kind, 'city', l.city, 'address', l.address, 'contact_name', l.contact_name, 'phone', l.phone, 'email', l.email, 'instagram', l.instagram, 'size', l.size, 'note', l.note, 'status', l.status, 'created_at', l.created_at) order by l.created_at)
      from public.venue_leads l where l.status = 'new' or (l.status = 'approved' and not exists (select 1 from public.venue_members where venue_id = l.venue_id))), '[]'),
    'reviews', coalesce((select jsonb_agg(private.event_json(e) || jsonb_build_object('venue', jsonb_build_object('name', v.name, 'kind', v.kind, 'city', v.city, 'address', v.address, 'fee_bps', v.fee_bps), 'contact', jsonb_build_object('name', c.contact_name, 'phone', c.phone, 'instagram', c.instagram)) order by e.starts_at)
      from public.events e join public.venues v on v.id = e.venue_id left join public.venue_contacts c on c.venue_id = v.id where e.status = 'review'), '[]'),
    'venues', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'city', v.city, 'fee_bps', v.fee_bps, 'live', (select count(*) from public.events where venue_id = v.id and status = 'published' and starts_at > now()), 'tickets', coalesce(s.n, 0), 'gross', coalesce(s.g, 0), 'fee', coalesce(s.f, 0)) order by coalesce(s.f, 0) desc, v.name)
      from public.venues v left join (select e.venue_id, sum(o.subtotal) g, sum(o.fee) f, sum((select sum(quantity) from public.order_items where order_id = o.id)) n from public.orders o join public.events e on e.id = o.event_id where o.status = 'paid' group by 1) s on s.venue_id = v.id where v.status = 'approved'), '[]'));
end $$;

create or replace function private.catalog() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'category', e.category, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'min_age', e.min_age, 'description', e.description, 'lineup', e.lineup, 'flyer_url', e.flyer_url, 'paused', e.status = 'paused', 'place', e.place, 'address', e.address, 'city', e.city,
    'venue', jsonb_build_object('id', v.id, 'name', v.name, 'city', v.city, 'area', v.area, 'address', v.address, 'fee_bps', v.fee_bps),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'note', t.note, 'price', t.price, 'state', a.state, 'few_left', a.few_left) order by t.position), '[]') from public.ticket_types t join private.availability(e.id) a on a.ticket_type_id = t.id where t.event_id = e.id)) order by e.starts_at), '[]')
  from (select * from public.events where status in ('published','paused') and first_published_at is not null and starts_at > now() - interval '6 hours' order by starts_at limit 200) e join public.venues v on v.id = e.venue_id and v.status = 'approved' $$;

create function public.save_event(p jsonb) returns uuid language sql set search_path = '' as $$ select private.save_event(p) $$;
create function public.review_event(event uuid, approve boolean, comment text default '') returns void language sql set search_path = '' as $$ select private.review_event(event, approve, comment) $$;
create function public.save_address(venue uuid, address text, area text default '') returns void language sql set search_path = '' as $$ select private.save_address(venue, address, area) $$;
create function public.set_fee(venue uuid, fee_bps int) returns void language sql set search_path = '' as $$ select private.set_fee(venue, fee_bps) $$;
create function public.my_panel() returns jsonb language sql stable set search_path = '' as $$ select private.my_panel() $$;
create function public.event_buyers(event uuid) returns jsonb language sql stable set search_path = '' as $$ select private.event_buyers(event) $$;
create function public.admin_panel() returns jsonb language sql stable set search_path = '' as $$ select private.admin_panel() $$;
revoke all on function private.save_event(jsonb), private.review_event(uuid, boolean, text), private.save_address(uuid, text, text), private.set_fee(uuid, int), private.event_json(public.events), private.my_panel(), private.event_buyers(uuid), private.admin_panel(),
  public.save_event(jsonb), public.review_event(uuid, boolean, text), public.save_address(uuid, text, text), public.set_fee(uuid, int), public.my_panel(), public.event_buyers(uuid), public.admin_panel() from public, anon, authenticated;
grant execute on function private.save_event(jsonb), private.review_event(uuid, boolean, text), private.save_address(uuid, text, text), private.set_fee(uuid, int), private.my_panel(), private.event_buyers(uuid), private.admin_panel(),
  public.save_event(jsonb), public.review_event(uuid, boolean, text), public.save_address(uuid, text, text), public.set_fee(uuid, int), public.my_panel(), public.event_buyers(uuid), public.admin_panel() to authenticated;

-- flyers: se ven sin cuenta; cada recinto sube solo a su carpeta y no puede pisar ni borrar
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('flyers', 'flyers', true, 1048576, '{image/jpeg}') on conflict (id) do nothing;
create policy "cada recinto sube sus flyers" on storage.objects for insert to authenticated with check (bucket_id = 'flyers' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and (select private.member_of((case when name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' then split_part(name, '/', 1) end)::uuid, '{owner,staff}')));
