-- Klick-Zeitpunkt = Moment der Vergabe (nach der Sperre), nicht Beginn der Anfrage.
-- Sonst kann die Wartelisten-Reihenfolge bei Klicks im Millisekundenabstand von der Vergabe abweichen (Lasttest 15.12.).
create or replace function public.commit_registration(p_profile uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  r public.registrations;
  opens timestamptz;
  taken int;
begin
  select * into ed from public.editions where is_active for update;
  if not found then raise exception 'no_edition'; end if;
  select * into r from public.registrations where edition_id = ed.id and profile_id = p_profile for update;
  if not found then raise exception 'not_registered'; end if;
  if r.status <> 'registered' then
    return jsonb_build_object('status', r.status, 'changed', false, 'reserved_until', r.reserved_until);
  end if;
  select opens_at into opens from public.invites where id = r.invite_id;
  if opens is null or opens > now() then raise exception 'not_open'; end if;

  select count(*) into taken from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed');
  -- Wer schon auf der Warteliste steht, geht vor
  if taken < ed.capacity and not exists (select 1 from public.registrations where edition_id = ed.id and status = 'waitlist') then
    if r.details_done_at is not null and exists (select 1 from public.brought_games where registration_id = r.id) then
      update public.registrations set status = 'confirmed', committed_at = clock_timestamp() where id = r.id returning * into r;
    else
      update public.registrations set status = 'reserved', committed_at = clock_timestamp(), reserved_until = clock_timestamp() + interval '48 hours'
        where id = r.id returning * into r;
    end if;
  else
    update public.registrations set status = 'waitlist', committed_at = clock_timestamp() where id = r.id returning * into r;
  end if;
  return jsonb_build_object('status', r.status, 'changed', true, 'reserved_until', r.reserved_until);
end $$;
