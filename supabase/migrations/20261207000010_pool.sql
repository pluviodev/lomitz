-- Spiele-Pool mit Namen der Mitbringenden; keine Antworten, kein Bezahlstatus.
-- Spiele abgesagter Anmeldungen fallen raus.
create view public.pool_games as
  select bg.id, r.edition_id, bg.registration_id, r.profile_id as owner_id, p.name as owner_name,
         bg.bgg_id, bg.free_name, bg.note, bg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url,
         g.min_players, g.max_players, g.playing_time, g.weight
  from public.brought_games bg
  join public.registrations r on r.id = bg.registration_id
  join public.profiles p on p.id = r.profile_id
  left join public.games g on g.bgg_id = bg.bgg_id
  where r.status <> 'cancelled';

create view public.pool_interest as
  select gi.brought_game_id, gi.profile_id, gi.kind, p.name
  from public.game_interest gi
  join public.profiles p on p.id = gi.profile_id;

revoke all on public.pool_games, public.pool_interest from anon;
grant select on public.pool_games, public.pool_interest to authenticated, service_role;
