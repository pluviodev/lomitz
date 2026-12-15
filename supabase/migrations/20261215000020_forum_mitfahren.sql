-- jh 15.12.: Forum (Fragen & Antworten) und Mitfahrbörse – beides nur für „Dabei“, Namen nur als Vorname,
-- keine Mails, alles im Portal. Mitfahrt ist Pflichtangabe in den Eckdaten.

-- Mitfahrt in den Eckdaten
alter table public.registrations
  add column ride_mode text check (ride_mode in ('car', 'seek', 'self')),
  add column ride_from text not null default '',
  add column ride_seats int check (ride_seats between 0 and 8);

-- Wer schon Eckdaten hatte, muss die Mitfahrt noch angeben (übrige Angaben bleiben stehen)
update public.registrations set details_done_at = null where details_done_at is not null and ride_mode is null;

-- Wächter: Mitfahrt nur über save_details (wie die übrigen Eckdaten)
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
     or new.details_done_at is distinct from old.details_done_at
     or new.ride_mode is distinct from old.ride_mode or new.ride_from <> old.ride_from
     or new.ride_seats is distinct from old.ride_seats then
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

-- Eckdaten jetzt mit Mitfahrt
drop function public.save_details(uuid, date, date, jsonb);
create function public.save_details(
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
      if not exists (select 1 from public.duties where id = v::uuid and edition_id = ed.id) then raise exception 'bad_duty'; end if;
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

-- Eigene „Dabei“-Anmeldung der aktiven Ausgabe (null = nicht dabei)
create function public.my_dabei_reg() returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.registrations r join public.editions e on e.id = r.edition_id
  where e.is_active and r.profile_id = auth.uid() and r.status = 'confirmed'
$$;

create function public.first_name(n text) returns text
language sql immutable set search_path = '' as $$ select split_part(trim(n), ' ', 1) $$;

-- Forum
create table public.forum_topics (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  author_reg uuid references public.registrations(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 140),
  body text not null default '' check (length(body) <= 4000),
  done boolean not null default false,
  created_at timestamptz not null default now(),
  last_activity timestamptz not null default now()
);
create index on public.forum_topics (edition_id, last_activity desc);

create table public.forum_posts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.forum_topics(id) on delete cascade,
  author_reg uuid references public.registrations(id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.forum_posts (topic_id, created_at);

create function public.forum_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.forum_topics set last_activity = now() where id = new.topic_id;
  return new;
end $$;
create trigger forum_touch after insert on public.forum_posts for each row execute function public.forum_touch();

alter table public.forum_topics enable row level security;
alter table public.forum_posts enable row level security;

create policy forum_topics_read on public.forum_topics for select to authenticated
  using (public.my_dabei_reg() is not null or public.is_orga());
create policy forum_topics_insert on public.forum_topics for insert to authenticated
  with check (author_reg = public.my_dabei_reg()
    and edition_id = (select id from public.editions where is_active));
create policy forum_topics_update on public.forum_topics for update to authenticated
  using (author_reg = public.my_dabei_reg() or public.is_orga())
  with check (author_reg = public.my_dabei_reg() or public.is_orga());
create policy forum_topics_delete on public.forum_topics for delete to authenticated
  using (author_reg = public.my_dabei_reg() or public.is_orga());

create policy forum_posts_read on public.forum_posts for select to authenticated
  using (public.my_dabei_reg() is not null or public.is_orga());
create policy forum_posts_insert on public.forum_posts for insert to authenticated
  with check (author_reg = public.my_dabei_reg());
create policy forum_posts_delete on public.forum_posts for delete to authenticated
  using (author_reg = public.my_dabei_reg() or public.is_orga());

-- Nur Titel/Text/erledigt dürfen geändert werden (Autor, Ausgabe, Zeiten nicht)
create function public.forum_topics_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.author_reg is distinct from old.author_reg or new.edition_id <> old.edition_id or new.created_at <> old.created_at then
    raise exception 'Nicht änderbar' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger forum_topics_guard before update on public.forum_topics for each row execute function public.forum_topics_guard();

-- Lesesichten mit Vornamen (Eigentümerrechte → filtern selbst)
create view public.forum_topic_list as
  select t.id, t.edition_id, t.title, t.body, t.done, t.created_at, t.last_activity,
         t.author_reg, public.first_name(p.name) as author,
         (select count(*)::int from public.forum_posts fp where fp.topic_id = t.id) as replies,
         (t.author_reg is not null and t.author_reg = public.my_dabei_reg()) as mine
  from public.forum_topics t
  left join public.registrations r on r.id = t.author_reg
  left join public.profiles p on p.id = r.profile_id
  where public.my_dabei_reg() is not null or public.is_orga();

create view public.forum_post_list as
  select fp.id, fp.topic_id, fp.body, fp.created_at, fp.author_reg, public.first_name(p.name) as author,
         (fp.author_reg is not null and fp.author_reg = public.my_dabei_reg()) as mine
  from public.forum_posts fp
  left join public.registrations r on r.id = fp.author_reg
  left join public.profiles p on p.id = r.profile_id
  where public.my_dabei_reg() is not null or public.is_orga();

-- Mitfahrbörse
create table public.ride_requests (
  id uuid primary key default gen_random_uuid(),
  from_reg uuid not null references public.registrations(id) on delete cascade,
  to_reg uuid not null references public.registrations(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  check (from_reg <> to_reg),
  unique (from_reg, to_reg)
);

create table public.ride_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.ride_requests(id) on delete cascade,
  author_reg uuid not null references public.registrations(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.ride_messages (request_id, created_at);

alter table public.ride_requests enable row level security;
alter table public.ride_messages enable row level security;

-- Lesen: Beteiligte und Orga. Schreiben der Anfragen nur über RPCs (Plätze prüfen).
create policy ride_requests_read on public.ride_requests for select to authenticated
  using (public.my_dabei_reg() in (from_reg, to_reg) or public.is_orga());
create policy ride_messages_read on public.ride_messages for select to authenticated
  using (public.is_orga() or exists (select 1 from public.ride_requests q where q.id = request_id
    and public.my_dabei_reg() in (q.from_reg, q.to_reg)));
create policy ride_messages_insert on public.ride_messages for insert to authenticated
  with check (author_reg = public.my_dabei_reg() and exists (select 1 from public.ride_requests q
    where q.id = request_id and q.status in ('open', 'accepted') and author_reg in (q.from_reg, q.to_reg)));

-- Freie Plätze eines Autos
create function public.ride_free(p_reg uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(r.ride_seats, 0) - (select count(*)::int from public.ride_requests q
    where q.status = 'accepted' and p_reg in (q.from_reg, q.to_reg))
  from public.registrations r where r.id = p_reg
$$;

-- Börse: alle „Dabei“ mit Auto oder Gesuch, nur für „Dabei“/Orga
create view public.ride_board as
  select r.id as reg_id, public.first_name(p.name) as name, r.ride_mode, r.ride_from, r.ride_seats,
         case when r.ride_mode = 'car' then public.ride_free(r.id) end as seats_free,
         r.arrival_day, r.departure_day, (r.id = public.my_dabei_reg()) as mine
  from public.registrations r
  join public.editions e on e.id = r.edition_id and e.is_active
  join public.profiles p on p.id = r.profile_id
  where r.status = 'confirmed' and r.ride_mode in ('car', 'seek')
    and (public.my_dabei_reg() is not null or public.is_orga());

-- Meine Anfragen mit Gegenüber (Vorname) und Richtung
create view public.my_ride_requests as
  select q.id, q.status, q.created_at, q.from_reg, q.to_reg,
         (q.from_reg = public.my_dabei_reg()) as outgoing,
         public.first_name(p.name) as other_name,
         o.ride_mode as other_mode, o.ride_from as other_from
  from public.ride_requests q
  join public.registrations o on o.id = case when q.from_reg = public.my_dabei_reg() then q.to_reg else q.from_reg end
  join public.profiles p on p.id = o.profile_id
  where public.my_dabei_reg() in (q.from_reg, q.to_reg);

create view public.ride_message_list as
  select m.id, m.request_id, m.body, m.created_at, public.first_name(p.name) as author,
         (m.author_reg = public.my_dabei_reg()) as mine
  from public.ride_messages m
  join public.registrations r on r.id = m.author_reg
  join public.profiles p on p.id = r.profile_id
  where exists (select 1 from public.ride_requests q where q.id = m.request_id
    and public.my_dabei_reg() in (q.from_reg, q.to_reg));

-- Anfragen: Suchende fragen beim Auto an, Fahrer bieten Suchenden an
create function public.ride_request(p_to uuid, p_message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.my_dabei_reg();
  a public.registrations;
  b public.registrations;
  q_id uuid;
begin
  if me is null then raise exception 'not_dabei' using errcode = '42501'; end if;
  select * into a from public.registrations where id = me;
  select * into b from public.registrations where id = p_to and status = 'confirmed' and edition_id = a.edition_id;
  if not found then raise exception 'not_found'; end if;
  if not ((a.ride_mode = 'seek' and b.ride_mode = 'car') or (a.ride_mode = 'car' and b.ride_mode = 'seek')) then
    raise exception 'bad_pair';
  end if;
  if exists (select 1 from public.ride_requests where status in ('open', 'accepted')
             and ((from_reg = me and to_reg = p_to) or (from_reg = p_to and to_reg = me))) then
    raise exception 'exists';
  end if;
  delete from public.ride_requests where from_reg = me and to_reg = p_to;  -- alte abgelehnte/zurückgezogene
  insert into public.ride_requests (from_reg, to_reg) values (me, p_to) returning id into q_id;
  if length(trim(coalesce(p_message, ''))) > 0 then
    insert into public.ride_messages (request_id, author_reg, body) values (q_id, me, left(trim(p_message), 2000));
  end if;
  return q_id;
end $$;

-- Antworten (Empfänger) oder zurückziehen (Absender); bei Zusage Plätze prüfen
create function public.ride_answer(p_request uuid, p_status text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.my_dabei_reg();
  q public.ride_requests;
  car uuid;
begin
  if me is null then raise exception 'not_dabei' using errcode = '42501'; end if;
  select * into q from public.ride_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  if p_status in ('accepted', 'declined') then
    if q.to_reg <> me or q.status <> 'open' then raise exception 'not_allowed'; end if;
  elsif p_status = 'withdrawn' then
    if me not in (q.from_reg, q.to_reg) or q.status not in ('open', 'accepted') then raise exception 'not_allowed'; end if;
  else
    raise exception 'bad_status';
  end if;
  if p_status = 'accepted' then
    select id into car from public.registrations where id in (q.from_reg, q.to_reg) and ride_mode = 'car' for update;
    if public.ride_free(car) <= 0 then raise exception 'full'; end if;
  end if;
  update public.ride_requests set status = p_status where id = q.id;
  return p_status;
end $$;

revoke all on function public.ride_request(uuid, text), public.ride_answer(uuid, text) from public, anon;
grant execute on function public.ride_request(uuid, text), public.ride_answer(uuid, text) to authenticated;
revoke all on function public.my_dabei_reg(), public.ride_free(uuid) from public, anon;
grant execute on function public.my_dabei_reg(), public.ride_free(uuid) to authenticated, service_role;

-- Rechte ausdrücklich (Sichten nur select)
grant select, insert, update, delete on public.forum_topics, public.forum_posts, public.ride_requests, public.ride_messages to authenticated;
grant all on public.forum_topics, public.forum_posts, public.ride_requests, public.ride_messages to service_role;
revoke all on public.forum_topics, public.forum_posts, public.ride_requests, public.ride_messages,
  public.forum_topic_list, public.forum_post_list, public.ride_board, public.my_ride_requests, public.ride_message_list from anon;
grant select on public.forum_topic_list, public.forum_post_list, public.ride_board, public.my_ride_requests, public.ride_message_list
  to authenticated, service_role;
