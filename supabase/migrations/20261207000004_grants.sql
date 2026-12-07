-- Neue Supabase-Projekte vergeben keine Tabellenrechte mehr automatisch.
-- Rechte hier ausdrücklich; was jemand wirklich darf, regelt RLS.
-- Sichten bekommen NUR select: eine Sicht läuft mit Eigentümerrechten,
-- Schreiben darüber würde RLS umgehen.
-- Neue Tabellen in späteren Migrationen: dort ebenfalls ausdrücklich granten.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.editions, public.schedule_items, public.profiles, public.invites,
  public.registrations, public.games, public.brought_games, public.game_interest,
  public.news, public.mail_log
to authenticated;

grant all on
  public.editions, public.schedule_items, public.profiles, public.invites,
  public.registrations, public.games, public.brought_games, public.game_interest,
  public.news, public.mail_log
to service_role;

grant select on public.portal_info, public.profile_names, public.participants_public to service_role;
