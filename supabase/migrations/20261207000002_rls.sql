-- Zugriffsregeln (Spec §5 „Zugriffsregeln“)

create function public.is_orga() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('helper','admin'))
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create function public.owns_registration(reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registrations where id = reg and profile_id = auth.uid())
$$;

alter table public.editions       enable row level security;
alter table public.schedule_items enable row level security;
alter table public.profiles       enable row level security;
alter table public.invites        enable row level security;
alter table public.registrations  enable row level security;
alter table public.games          enable row level security;
alter table public.brought_games  enable row level security;
alter table public.game_interest  enable row level security;
alter table public.news           enable row level security;
alter table public.mail_log       enable row level security;

-- editions: aktive lesen alle mit Login, alte nur Admin; schreiben nur Admin
create policy editions_read on public.editions for select to authenticated
  using (is_active or public.is_admin());
create policy editions_admin on public.editions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- schedule_items: wie editions
create policy schedule_read on public.schedule_items for select to authenticated
  using (public.is_admin() or exists (select 1 from public.editions e where e.id = edition_id and e.is_active));
create policy schedule_admin on public.schedule_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles: eigene Zeile oder Orga; Namen anderer über Sicht profile_names
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_orga());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- invites: nur Admin
create policy invites_admin on public.invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- registrations: eigene oder Orga; Anlegen nur über Edge Function (service role)
create policy reg_read on public.registrations for select to authenticated
  using (profile_id = auth.uid() or public.is_orga());
create policy reg_update on public.registrations for update to authenticated
  using (profile_id = auth.uid() or public.is_orga())
  with check (profile_id = auth.uid() or public.is_orga());

-- games: lesen alle mit Login; schreiben nur Edge Function
create policy games_read on public.games for select to authenticated using (true);

-- brought_games: lesen alle mit Login; schreiben nur zur eigenen Anmeldung
create policy bg_read on public.brought_games for select to authenticated using (true);
create policy bg_insert on public.brought_games for insert to authenticated
  with check (public.owns_registration(registration_id));
create policy bg_update on public.brought_games for update to authenticated
  using (public.owns_registration(registration_id)) with check (public.owns_registration(registration_id));
create policy bg_delete on public.brought_games for delete to authenticated
  using (public.owns_registration(registration_id));

-- game_interest: lesen alle mit Login; eigene Zeilen setzen/löschen
create policy gi_read on public.game_interest for select to authenticated using (true);
create policy gi_insert on public.game_interest for insert to authenticated
  with check (profile_id = auth.uid());
create policy gi_delete on public.game_interest for delete to authenticated
  using (profile_id = auth.uid());

-- news: lesen alle mit Login; Orga schreibt
create policy news_read on public.news for select to authenticated using (true);
create policy news_orga on public.news for all to authenticated
  using (public.is_orga()) with check (public.is_orga());

-- mail_log: Orga liest; schreiben nur Edge Functions
create policy mail_log_read on public.mail_log for select to authenticated using (public.is_orga());

-- Wächter: Spalten, die RLS nicht einzeln schützen kann.
-- auth.uid() is null = service role / Migration → alles erlaubt.
create function public.registrations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;

  if new.edition_id <> old.edition_id or new.profile_id <> old.profile_id
     or new.invite_id is distinct from old.invite_id or new.is_returning <> old.is_returning
     or new.registered_at <> old.registered_at or new.price_category <> old.price_category
     or new.amount is distinct from old.amount then
    if not public.is_admin() then raise exception 'Nur Admin darf das ändern' using errcode = '42501'; end if;
  end if;

  if new.paid <> old.paid or new.paid_at is distinct from old.paid_at then
    if not public.is_orga() then raise exception 'Nur Orga darf Bezahlt setzen' using errcode = '42501'; end if;
  end if;

  if new.status <> old.status then
    if new.status = 'cancelled' and old.profile_id = auth.uid() then
      new.cancelled_at := now();
    elsif not public.is_admin() then
      raise exception 'Nur Admin darf den Status setzen' using errcode = '42501';
    end if;
  elsif new.cancelled_at is distinct from old.cancelled_at and not public.is_admin() then
    raise exception 'Nur Admin darf das ändern' using errcode = '42501';
  end if;

  return new;
end $$;

create trigger registrations_guard before update on public.registrations
  for each row execute function public.registrations_guard();

create function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.role <> old.role or new.email <> old.email or new.id <> old.id) and not public.is_admin() then
    raise exception 'Nur Admin darf das ändern' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- Sichten (laufen mit Rechten des Eigentümers → zeigen bewusst nur unkritische Spalten)
create view public.portal_info as
  select title, starts_on, ends_on, location from public.editions where is_active;

create view public.profile_names as
  select id, name from public.profiles;

create view public.participants_public as
  select r.edition_id, p.name
  from public.registrations r join public.profiles p on p.id = r.profile_id
  where r.status = 'confirmed';

-- Anonym: nichts außer portal_info
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
grant select on public.portal_info to anon, authenticated;
revoke all on public.profile_names, public.participants_public from anon;
grant select on public.profile_names, public.participants_public to authenticated;
