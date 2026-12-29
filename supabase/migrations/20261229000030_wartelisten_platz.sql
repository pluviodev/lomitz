-- Eigener Platz auf der Warteliste, in derselben Reihenfolge wie beim Nachrücken (null = nicht auf der Warteliste)
create function public.my_waitlist_position() returns int
language sql stable security definer set search_path = '' as $$
  select pos::int from (
    select r.profile_id, row_number() over (
             order by public.has_held_seat(r.id) desc, r.committed_at nulls last, r.registered_at) as pos
    from public.registrations r join public.editions e on e.id = r.edition_id and e.is_active
    where r.status = 'waitlist'
  ) w where w.profile_id = auth.uid()
$$;
revoke all on function public.my_waitlist_position() from public, anon;
grant execute on function public.my_waitlist_position() to authenticated;
