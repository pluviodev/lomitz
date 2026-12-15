-- Dienste gelten nur an bestimmten Tagen (null = an allen Tagen der Ausgabe)
alter table public.duties add column days date[];

-- Eckdaten: gewählter Dienst muss an dem Tag angeboten sein
create or replace function public.save_details(
  p_profile uuid, p_arrival date, p_departure date, p_choices jsonb,
  p_ride_mode text, p_ride_from text, p_ride_seats int
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  r public.registrations;
  d date;
  v text;
  taken int;
begin
  select * into ed from public.editions where is_active for update;
  if not found then raise exception 'no_edition'; end if;
  select * into r from public.registrations where edition_id = ed.id and profile_id = p_profile for update;
  if not found or r.status not in ('registered', 'reserved', 'confirmed', 'waitlist') then raise exception 'not_allowed'; end if;
  if r.status = 'reserved' and r.reserved_until < now() then raise exception 'expired'; end if;
  if p_arrival is null or p_departure is null or p_arrival < ed.starts_on or p_departure > ed.ends_on or p_departure < p_arrival then
    raise exception 'bad_days';
  end if;
  if not exists (select 1 from public.brought_games where registration_id = r.id) then raise exception 'no_game'; end if;
  if p_ride_mode is null or p_ride_mode not in ('car', 'seek', 'self') then raise exception 'bad_ride'; end if;
  if p_ride_mode in ('car', 'seek') and length(trim(coalesce(p_ride_from, ''))) = 0 then raise exception 'bad_ride'; end if;
  if p_ride_mode = 'car' and (p_ride_seats is null or p_ride_seats < 0 or p_ride_seats > 8) then raise exception 'bad_ride'; end if;
  -- Schon zugesagte Mitfahrer: nicht weniger Plätze als vergeben, Auto nicht einfach abmelden
  select count(*) into taken from public.ride_requests
    where status = 'accepted' and r.id in (from_reg, to_reg);
  if taken > 0 and r.ride_mode = 'car' and (p_ride_mode <> 'car' or p_ride_seats < taken) then raise exception 'ride_taken'; end if;
  if taken > 0 and r.ride_mode = 'seek' and p_ride_mode <> 'seek' then raise exception 'ride_taken'; end if;

  delete from public.duty_choices where registration_id = r.id;
  for d in select generate_series(p_arrival, p_departure, interval '1 day')::date loop
    if not (coalesce(p_choices, '{}'::jsonb) ? d::text) then raise exception 'missing_day'; end if;
    v := p_choices ->> d::text;
    if v is not null then
      if not exists (select 1 from public.duties where id = v::uuid and edition_id = ed.id and (days is null or d = any(days))) then raise exception 'bad_duty'; end if;
    end if;
    insert into public.duty_choices (registration_id, day, duty_id) values (r.id, d, v::uuid);
  end loop;

  update public.registrations set arrival_day = p_arrival, departure_day = p_departure,
    ride_mode = p_ride_mode, ride_from = case when p_ride_mode = 'self' then '' else left(trim(p_ride_from), 80) end,
    ride_seats = case when p_ride_mode = 'car' then p_ride_seats else null end,
    details_done_at = coalesce(details_done_at, now()), reserved_until = null,
    status = case when status = 'reserved' then 'confirmed' else status end
    where id = r.id;
  return jsonb_build_object('confirmed_now', r.status = 'reserved');
end $$;
revoke all on function public.save_details(uuid, date, date, jsonb, text, text, int) from public, anon, authenticated;
grant execute on function public.save_details(uuid, date, date, jsonb, text, text, int) to service_role;

