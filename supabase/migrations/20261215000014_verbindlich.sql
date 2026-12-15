-- M6 (jh 15.12.26): Vorab-Anmeldung über den Link, verbindliche Anmeldung ab Freischalt-Zeitpunkt je Link,
-- 48 h reservierter Platz für die Eckdaten (An-/Abreise, Dienste, mind. ein Spiel), danach „Dabei“.
-- Eckdaten kann man schon als Vorangemeldeter eintragen → beim Klick dann sofort „Dabei“.
-- Dienste sind nur Angaben (keine Höchstzahl), den Plan macht die Orga später.

-- Freischaltung je Link
alter table public.invites add column opens_at timestamptz, add column open_mail_sent_at timestamptz;

-- Wird der Zeitpunkt (wieder) in die Zukunft gelegt, geht die Freischalt-Mail zum neuen Zeitpunkt raus.
create function public.invites_reopen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.opens_at is distinct from old.opens_at and (new.opens_at is null or new.opens_at > now()) then
    new.open_mail_sent_at := null;
  end if;
  return new;
end $$;
create trigger invites_reopen before update on public.invites
  for each row execute function public.invites_reopen();

-- Neue Status + Eckdaten
alter table public.registrations drop constraint registrations_status_check;
alter table public.registrations add constraint registrations_status_check
  check (status in ('registered','reserved','confirmed','waitlist','expired','cancelled'));
alter table public.registrations
  add column committed_at timestamptz,
  add column reserved_until timestamptz,
  add column arrival_day date,
  add column departure_day date,
  add column details_done_at timestamptz;

-- Dienste
create table public.duties (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  sort int not null default 0
);
create index on public.duties (edition_id, sort);

-- Wahl je Tag vor Ort: duty_id null = nichts
create table public.duty_choices (
  registration_id uuid not null references public.registrations(id) on delete cascade,
  day date not null,
  duty_id uuid references public.duties(id) on delete set null,
  primary key (registration_id, day)
);
create index on public.duty_choices (duty_id, day);

alter table public.duties enable row level security;
alter table public.duty_choices enable row level security;

create policy duties_read on public.duties for select to authenticated
  using (public.is_admin() or exists (select 1 from public.editions e where e.id = edition_id and e.is_active));
create policy duties_admin on public.duties for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- Wahl: eigene oder Orga lesen; schreiben nur über save_details (service role)
create policy duty_choices_read on public.duty_choices for select to authenticated
  using (public.owns_registration(registration_id) or public.is_orga());

-- Wächter: neue Spalten nur über Functions/Admin
create or replace function public.registrations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;

  if new.edition_id <> old.edition_id or new.profile_id <> old.profile_id
     or new.invite_id is distinct from old.invite_id or new.is_returning <> old.is_returning or new.is_orga <> old.is_orga
     or new.registered_at <> old.registered_at or new.price_category <> old.price_category
     or new.amount is distinct from old.amount
     or new.committed_at is distinct from old.committed_at or new.reserved_until is distinct from old.reserved_until
     or new.arrival_day is distinct from old.arrival_day or new.departure_day is distinct from old.departure_day
     or new.details_done_at is distinct from old.details_done_at then
    if not public.is_admin() then raise exception 'Nur Admin darf das ändern' using errcode = '42501'; end if;
  end if;

  if new.paid <> old.paid or new.paid_at is distinct from old.paid_at then
    if not public.is_orga() then raise exception 'Nur Orga darf Bezahlt setzen' using errcode = '42501'; end if;
  end if;

  if new.status <> old.status then
    if new.status = 'cancelled' and old.profile_id = auth.uid() then
      new.cancelled_at := now();
      new.reserved_until := null;
    elsif not public.is_admin() then
      raise exception 'Nur Admin darf den Status setzen' using errcode = '42501';
    end if;
  elsif new.cancelled_at is distinct from old.cancelled_at and not public.is_admin() then
    raise exception 'Nur Admin darf das ändern' using errcode = '42501';
  end if;

  return new;
end $$;

-- Sichten (Eigentümerrechte → filtern selbst)
create view public.my_opening as
  select r.id as registration_id, r.edition_id, i.opens_at
  from public.registrations r left join public.invites i on i.id = r.invite_id
  where r.profile_id = auth.uid();

-- Spiele-Pool: andere sehen nur Spiele von „Dabei“, die eigenen sieht man immer
create or replace view public.pool_games as
  select bg.id, r.edition_id, bg.registration_id, bg.collection_id, r.profile_id as owner_id, p.name as owner_name,
         cg.bgg_id, cg.free_name, cg.note, bg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url,
         g.min_players, g.max_players, g.playing_time, g.weight,
         r.status as reg_status
  from public.brought_games bg
  join public.registrations r on r.id = bg.registration_id
  join public.profiles p on p.id = r.profile_id
  join public.collection_games cg on cg.id = bg.collection_id
  left join public.games g on g.bgg_id = cg.bgg_id
  where r.status <> 'cancelled' and (r.status = 'confirmed' or r.profile_id = auth.uid());

-- „Ich bin wirklich dabei“: first come, first served. Sperre auf der Ausgabe → keine Doppelvergabe.
create function public.commit_registration(p_profile uuid) returns jsonb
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
      update public.registrations set status = 'confirmed', committed_at = now() where id = r.id returning * into r;
    else
      update public.registrations set status = 'reserved', committed_at = now(), reserved_until = now() + interval '48 hours'
        where id = r.id returning * into r;
    end if;
  else
    update public.registrations set status = 'waitlist', committed_at = now() where id = r.id returning * into r;
  end if;
  return jsonb_build_object('status', r.status, 'changed', true, 'reserved_until', r.reserved_until);
end $$;

-- Eckdaten speichern (auch schon vorab); aus „reserviert“ wird „dabei“.
create function public.save_details(p_profile uuid, p_arrival date, p_departure date, p_choices jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  r public.registrations;
  d date;
  v text;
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

  delete from public.duty_choices where registration_id = r.id;
  for d in select generate_series(p_arrival, p_departure, interval '1 day')::date loop
    if not (coalesce(p_choices, '{}'::jsonb) ? d::text) then raise exception 'missing_day'; end if;
    v := p_choices ->> d::text;
    if v is not null then
      if not exists (select 1 from public.duties where id = v::uuid and edition_id = ed.id) then raise exception 'bad_duty'; end if;
    end if;
    insert into public.duty_choices (registration_id, day, duty_id) values (r.id, d, v::uuid);
  end loop;

  update public.registrations set arrival_day = p_arrival, departure_day = p_departure,
    details_done_at = coalesce(details_done_at, now()), reserved_until = null,
    status = case when status = 'reserved' then 'confirmed' else status end
    where id = r.id;
  return jsonb_build_object('confirmed_now', r.status = 'reserved');
end $$;

-- Takt (Cron alle 5 Min): Verfall, Nachrücken, fällige Freischaltungen. Gibt zu verschickende Mails zurück.
create function public.admission_tick() returns jsonb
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
  -- Nachrücken: wer die Eckdaten schon hat, ist sofort dabei, sonst 48 h reserviert
  for x in select r.id, (r.details_done_at is not null and exists (select 1 from public.brought_games b where b.registration_id = r.id)) as complete
           from public.registrations r where r.edition_id = ed.id and r.status = 'waitlist'
           order by r.committed_at nulls last, r.registered_at limit greatest(free, 0) loop
    if x.complete then
      update public.registrations set status = 'confirmed', committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'confirmed', 'registration_id', x.id);
    else
      update public.registrations set status = 'reserved', reserved_until = now() + interval '48 hours',
        committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'reserved', 'registration_id', x.id);
    end if;
  end loop;

  for x in update public.invites set open_mail_sent_at = now()
           where edition_id = ed.id and kind <> 'orga' and not disabled and opens_at <= now() and open_mail_sent_at is null
           returning id loop
    mails := mails || coalesce((select jsonb_agg(jsonb_build_object('kind', 'open', 'registration_id', r.id))
      from public.registrations r where r.invite_id = x.id and r.status = 'registered'), '[]'::jsonb);
  end loop;
  return mails;
end $$;

revoke all on function public.commit_registration(uuid) from public, anon, authenticated;
revoke all on function public.save_details(uuid, date, date, jsonb) from public, anon, authenticated;
revoke all on function public.admission_tick() from public, anon, authenticated;
grant execute on function public.commit_registration(uuid) to service_role;
grant execute on function public.save_details(uuid, date, date, jsonb) to service_role;
grant execute on function public.admission_tick() to service_role;

-- Neue Ausgabe übernimmt auch die Dienste
create or replace function public.new_edition(
  p_source uuid, p_slug text, p_title text, p_starts date, p_ends date, p_activate boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  src public.editions;
  new_id uuid;
  shift int;
begin
  if not public.is_admin() then raise exception 'Nur Admin' using errcode = '42501'; end if;
  select * into src from public.editions where id = p_source;
  if not found then raise exception 'not_found'; end if;
  if p_ends < p_starts then raise exception 'Ende vor Start' using errcode = '22023'; end if;
  shift := p_starts - src.starts_on;
  if p_activate then update public.editions set is_active = false where is_active; end if;
  insert into public.editions (
    slug, title, starts_on, ends_on, location, address, capacity, price_regular, price_reduced, reduced_label,
    returning_deadline, cancel_fee_after, bank_recipient, bank_iban, payment_reference_pattern,
    info_md, faq_md, reminder_days_before, form_config, mail_templates, is_active)
  values (
    trim(p_slug), trim(p_title), p_starts, p_ends, src.location, src.address, src.capacity, src.price_regular,
    src.price_reduced, src.reduced_label, src.returning_deadline + shift, src.cancel_fee_after + shift,
    src.bank_recipient, src.bank_iban, src.payment_reference_pattern, src.info_md, src.faq_md,
    src.reminder_days_before, src.form_config, src.mail_templates, p_activate)
  returning id into new_id;
  insert into public.schedule_items (edition_id, day, time, title, description, sort)
    select new_id, day + shift, time, title, description, sort from public.schedule_items where edition_id = p_source;
  insert into public.info_sections (edition_id, kind, title, body_md, sort)
    select new_id, kind, title, body_md, sort from public.info_sections where edition_id = p_source;
  insert into public.duties (edition_id, name, sort)
    select new_id, name, sort from public.duties where edition_id = p_source;
  return new_id;
end $$;

-- Rechte ausdrücklich (Sichten nur select)
grant select, insert, update, delete on public.duties, public.duty_choices to authenticated;
grant all on public.duties, public.duty_choices to service_role;
revoke all on public.duties, public.duty_choices, public.my_opening from anon;
grant select on public.my_opening to authenticated, service_role;

-- Takt alle 5 Minuten (gleiches Vault-Geheimnis wie die Erinnerung)
select cron.schedule('lomitz-admission', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://pfoyyhgxpkjibhuoexiu.supabase.co/functions/v1/admission',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lomitz_cron_secret')),
    body := '{"action":"tick"}'::jsonb)
$cron$);
