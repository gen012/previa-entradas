-- Ingreso desde la lista, para quien no puede mostrar el QR. Mismo control de una sola vez.
create function private.check_in_ticket(e uuid, t uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not private.works_event(e, '{owner,staff,door}') then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select code into c from public.tickets where id = t and event_id = e;
  return private.check_in(e, coalesce(c, ''));
end $$;
create function public.check_in_ticket(event uuid, ticket uuid) returns jsonb language sql set search_path = '' as $$ select private.check_in_ticket(event, ticket) $$;
revoke all on function private.check_in_ticket(uuid, uuid), public.check_in_ticket(uuid, uuid) from public, anon, authenticated;
grant execute on function private.check_in_ticket(uuid, uuid), public.check_in_ticket(uuid, uuid) to authenticated;
