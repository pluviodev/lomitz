-- jh 15.12.: Orga-Helfer dürfen Dienste, Ablaufplan und FAQ & Haus pflegen (Rundmail regelt die Function).
drop policy schedule_admin on public.schedule_items;
create policy schedule_orga on public.schedule_items for all to authenticated
  using (public.is_orga()) with check (public.is_orga());

drop policy sections_admin on public.info_sections;
create policy sections_orga on public.info_sections for all to authenticated
  using (public.is_orga()) with check (public.is_orga());

drop policy duties_admin on public.duties;
create policy duties_orga on public.duties for all to authenticated
  using (public.is_orga()) with check (public.is_orga());
