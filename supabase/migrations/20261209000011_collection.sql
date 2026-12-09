-- Meine Sammlung (Spec §3, jh 09.12.26): eigene Spiele über die Jahre, Mitbringen daraus, Wünsche.

alter table public.profiles add column collection_public boolean not null default false;

create table public.collection_games (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  bgg_id int references public.games(bgg_id),
  free_name text,
  note text not null default '',
  created_at timestamptz not null default now(),
  check (bgg_id is not null or nullif(trim(free_name), '') is not null)
);
create index on public.collection_games (profile_id);
create unique index collection_games_one_bgg on public.collection_games (profile_id, bgg_id) where bgg_id is not null;

-- Bestehende mitgebrachte Spiele in die Sammlung ihrer Besitzer umziehen
alter table public.brought_games add column collection_id uuid references public.collection_games(id) on delete cascade;
do $$
declare b record; cid uuid;
begin
  for b in select bg.id, bg.bgg_id, bg.free_name, bg.note, bg.created_at, r.profile_id
           from public.brought_games bg join public.registrations r on r.id = bg.registration_id loop
    cid := null;
    if b.bgg_id is not null then
      select id into cid from public.collection_games where profile_id = b.profile_id and bgg_id = b.bgg_id;
    end if;
    if cid is null then
      insert into public.collection_games (profile_id, bgg_id, free_name, note, created_at)
      values (b.profile_id, b.bgg_id, b.free_name, b.note, b.created_at) returning id into cid;
    end if;
    update public.brought_games set collection_id = cid where id = b.id;
  end loop;
end $$;

drop view public.pool_games;
-- Doppelte Mitbringe-Zeilen (gleiches BGG-Spiel 2× bei einer Person) zusammenfassen
delete from public.brought_games a using public.brought_games b
  where a.registration_id = b.registration_id and a.collection_id = b.collection_id and a.created_at > b.created_at;
alter table public.brought_games alter column collection_id set not null;
alter table public.brought_games drop column bgg_id, drop column free_name, drop column note;
alter table public.brought_games add constraint brought_games_once unique (registration_id, collection_id);

create table public.game_wishes (
  collection_game_id uuid not null references public.collection_games(id) on delete cascade,
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_game_id, edition_id, profile_id)
);

create function public.owns_collection(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.collection_games where id = c and profile_id = auth.uid())
$$;

create function public.can_wish(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.collection_games cg join public.profiles p on p.id = cg.profile_id
    where cg.id = c and p.collection_public and cg.profile_id <> auth.uid())
$$;

alter table public.collection_games enable row level security;
alter table public.game_wishes enable row level security;

-- Sammlung: Tabelle nur eigene Zeilen; andere sehen sichtbare Sammlungen über die Sicht collection_items
create policy cg_own on public.collection_games for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Mitbringen: eigene Anmeldung UND eigenes Sammlungsspiel
drop policy bg_insert on public.brought_games;
drop policy bg_update on public.brought_games;
create policy bg_insert on public.brought_games for insert to authenticated
  with check (public.owns_registration(registration_id) and public.owns_collection(collection_id));
create policy bg_update on public.brought_games for update to authenticated
  using (public.owns_registration(registration_id))
  with check (public.owns_registration(registration_id) and public.owns_collection(collection_id));

-- Wünsche: nur bei sichtbarer fremder Sammlung, nur aktive Ausgabe; sehen nur Wünschende + Besitzer
create policy gw_read on public.game_wishes for select to authenticated
  using (profile_id = auth.uid() or public.owns_collection(collection_game_id));
create policy gw_insert on public.game_wishes for insert to authenticated
  with check (profile_id = auth.uid() and public.can_wish(collection_game_id)
              and exists (select 1 from public.editions e where e.id = edition_id and e.is_active));
create policy gw_delete on public.game_wishes for delete to authenticated
  using (profile_id = auth.uid());

-- Sichten (Eigentümerrechte → filtern selbst)
create view public.collection_items as
  select cg.id, cg.profile_id as owner_id, p.name as owner_name, cg.bgg_id, cg.free_name, cg.note, cg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url, g.min_players, g.max_players, g.playing_time, g.weight
  from public.collection_games cg
  join public.profiles p on p.id = cg.profile_id
  left join public.games g on g.bgg_id = cg.bgg_id
  where auth.uid() is not null and (cg.profile_id = auth.uid() or p.collection_public);

create view public.collection_wishes as
  select gw.collection_game_id, gw.edition_id, gw.profile_id, p.name, gw.created_at
  from public.game_wishes gw
  join public.profiles p on p.id = gw.profile_id
  join public.collection_games cg on cg.id = gw.collection_game_id
  where gw.profile_id = auth.uid() or cg.profile_id = auth.uid();

create view public.pool_games as
  select bg.id, r.edition_id, bg.registration_id, bg.collection_id, r.profile_id as owner_id, p.name as owner_name,
         cg.bgg_id, cg.free_name, cg.note, bg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url,
         g.min_players, g.max_players, g.playing_time, g.weight
  from public.brought_games bg
  join public.registrations r on r.id = bg.registration_id
  join public.profiles p on p.id = r.profile_id
  join public.collection_games cg on cg.id = bg.collection_id
  left join public.games g on g.bgg_id = cg.bgg_id
  where r.status <> 'cancelled';

-- Rechte ausdrücklich (Sichten nur select)
grant select, insert, update, delete on public.collection_games, public.game_wishes to authenticated;
grant all on public.collection_games, public.game_wishes to service_role;
revoke all on public.collection_games, public.game_wishes, public.collection_items, public.collection_wishes, public.pool_games from anon;
grant select on public.collection_items, public.collection_wishes, public.pool_games to authenticated, service_role;
