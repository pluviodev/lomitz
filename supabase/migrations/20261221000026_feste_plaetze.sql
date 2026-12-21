-- jh 21.12.: Orga- und Stammgast-Links halten ihre Plätze fest. Normale Links nehmen beliebig viele
-- Vorab-Anmeldungen an; beim Klick auf „Ich bin wirklich dabei“ gibt es für sie nur Plätze, die nicht
-- für Orga/Stammgäste freigehalten sind. Funktionen sonst wie 0023.

-- Freigehaltene Plätze: Vorangemeldete/Warteliste aus Orga-/Stammgast-Links plus deren ungenutzte Anmeldungen
create function public.held_seats(p_edition uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.registrations r join public.invites i on i.id = r.invite_id
          where r.edition_id = p_edition and r.status in ('registered', 'waitlist') and i.kind in ('orga', 'returning'))::int
       + (select coalesce(sum(greatest(i.max_uses - i.use_count, 0)), 0) from public.invites i
          where i.edition_id = p_edition and not i.disabled and i.kind in ('orga', 'returning') and i.max_uses is not null)::int
$$;
revoke all on function public.held_seats(uuid) from public, anon;
grant execute on function public.held_seats(uuid) to authenticated, service_role;

-- Hat diese Anmeldung einen festen Platz (über einen bestehenden Orga-/Stammgast-Link)?
create function public.has_held_seat(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registrations r join public.invites i on i.id = r.invite_id
                 where r.id = p_reg and i.kind in ('orga', 'returning'))
$$;
revoke all on function public.has_held_seat(uuid) from public, anon, authenticated;
grant execute on function public.has_held_seat(uuid) to service_role;

create or replace function public.commit_registration(p_profile uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  r public.registrations;
  opens timestamptz;
  taken int;
  held boolean;
  gets_seat boolean;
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
  held := public.has_held_seat(r.id);
  if held then
    -- Fester Platz: zählt schon in held_seats, darf also bis zur vollen Kapazität
    gets_seat := taken < ed.capacity;
  else
    -- Normal: nur freie, nicht freigehaltene Plätze, und wer schon auf der Warteliste steht, geht vor
    gets_seat := taken + public.held_seats(ed.id) < ed.capacity
      and not exists (select 1 from public.registrations w where w.edition_id = ed.id and w.status = 'waitlist'
                      and not public.has_held_seat(w.id));
  end if;

  if gets_seat then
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
  taken int;
begin
  select * into ed from public.editions where is_active for update;
  if not found then return mails; end if;

  for x in update public.registrations set status = 'expired', reserved_until = null
           where edition_id = ed.id and status = 'reserved' and reserved_until < now() returning id loop
    mails := mails || jsonb_build_object('kind', 'expired', 'registration_id', x.id);
  end loop;

  -- Nachrücken: feste Plätze zuerst, dann normale nur in nicht freigehaltene Plätze.
  -- Wer die Eckdaten schon hat, ist sofort dabei, sonst eine Woche reserviert.
  for x in select r.id, r.is_orga, public.has_held_seat(r.id) as held,
                  (r.details_done_at is not null and exists (select 1 from public.brought_games b where b.registration_id = r.id)) as complete
           from public.registrations r where r.edition_id = ed.id and r.status = 'waitlist'
           order by public.has_held_seat(r.id) desc, r.committed_at nulls last, r.registered_at loop
    select count(*) into taken from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed');
    if x.held then
      continue when taken >= ed.capacity;
    else
      exit when taken + public.held_seats(ed.id) >= ed.capacity;
    end if;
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

-- Der reguläre Link 2027 war auf 19 begrenzt (alte Regel) → unbegrenzt
update public.invites set max_uses = null
where kind = 'normal' and edition_id = (select id from public.editions where is_active);
