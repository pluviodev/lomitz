-- FAQ & Haus (jh 09.12.26): Abschnitte je Ausgabe – FAQ-Fragen, Haus-Infos (Hausordnung, Spülmaschine), Checklisten.

create table public.info_sections (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  kind text not null check (kind in ('faq', 'house', 'checklist')),
  title text not null,
  body_md text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.info_sections (edition_id, kind, sort);

alter table public.info_sections enable row level security;
create policy sections_read on public.info_sections for select to authenticated
  using (public.is_admin() or exists (select 1 from public.editions e where e.id = edition_id and e.is_active));
create policy sections_admin on public.info_sections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.info_sections to authenticated;
grant all on public.info_sections to service_role;
revoke all on public.info_sections from anon;

-- Neue Ausgabe nimmt die Abschnitte mit (das Haus bleibt dasselbe)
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
  return new_id;
end $$;
