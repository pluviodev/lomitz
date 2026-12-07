-- Admin darf Anmeldungen löschen (z. B. Test- oder Doppelanmeldungen). Der Account bleibt.
-- Teilnehmer sagen ab statt zu löschen; Helfer dürfen nicht löschen.
create policy reg_delete_admin on public.registrations for delete to authenticated
  using (public.is_admin());
