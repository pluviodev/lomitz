-- Eckdaten-Frist eine Woche statt 48 h (jh 20.12.). Funktionen wie 0022, nur die Frist geändert.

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
      update public.registrations set status = 'reserved', committed_at = clock_timestamp(), reserved_until = case when r.is_orga then null else clock_timestamp() + interval '7 days' end
        where id = r.id returning * into r;
    end if;
  else
    update public.registrations set status = 'waitlist', committed_at = clock_timestamp() where id = r.id returning * into r;
  end if;
  return jsonb_build_object('status', r.status, 'changed', true, 'reserved_until', r.reserved_until);
end $$;

create or replace function public.admission_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  mails jsonb := '[]'::jsonb;
  x record;
  free int;
begin
  select * into ed from public.editions where is_active for update;
  if not found then return mails; end if;

  for x in update public.registrations set status = 'expired', reserved_until = null
           where edition_id = ed.id and status = 'reserved' and reserved_until < now() returning id loop
    mails := mails || jsonb_build_object('kind', 'expired', 'registration_id', x.id);
  end loop;

  select ed.capacity - count(*) into free from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed');
  -- Nachrücken: wer die Eckdaten schon hat, ist sofort dabei, sonst eine Woche reserviert
  for x in select r.id, r.is_orga, (r.details_done_at is not null and exists (select 1 from public.brought_games b where b.registration_id = r.id)) as complete
           from public.registrations r where r.edition_id = ed.id and r.status = 'waitlist'
           order by r.committed_at nulls last, r.registered_at limit greatest(free, 0) loop
    if x.complete then
      update public.registrations set status = 'confirmed', committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'confirmed', 'registration_id', x.id);
    else
      update public.registrations set status = 'reserved', reserved_until = case when x.is_orga then null else now() + interval '7 days' end,
        committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'reserved', 'registration_id', x.id);
    end if;
  end loop;

  for x in update public.invites set open_mail_sent_at = now()
           where edition_id = ed.id and not disabled and opens_at <= now() and open_mail_sent_at is null
           returning id loop
    mails := mails || coalesce((select jsonb_agg(jsonb_build_object('kind', 'open', 'registration_id', r.id))
      from public.registrations r where r.invite_id = x.id and r.status = 'registered'), '[]'::jsonb);
  end loop;
  return mails;
end $$;

-- Wer gerade reserviert ist, bekommt die längere Frist ebenfalls
update public.registrations set reserved_until = committed_at + interval '7 days' where status = 'reserved' and reserved_until is not null;
