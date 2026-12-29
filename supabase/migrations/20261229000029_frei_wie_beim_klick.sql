-- „Frei“ auf der Zusagen-Seite: Kapazität minus Dabei/Reserviert minus einzeln festgehaltene Plätze (nur Admins)
create function public.free_seats_now() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  ed public.editions;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into ed from public.editions where is_active;
  if not found then return 0; end if;
  return greatest(0, ed.capacity
    - (select count(*) from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed'))::int
    - (select count(*) from public.registrations r join public.held_profiles h on h.profile_id = r.profile_id
       where r.edition_id = ed.id and r.invite_id is not null and r.status in ('registered', 'waitlist'))::int);
end $$;
revoke all on function public.free_seats_now() from public, anon;
grant execute on function public.free_seats_now() to authenticated;
