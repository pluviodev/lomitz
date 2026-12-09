-- M5: Erinnerung einmalig, neue Ausgabe per Knopf, täglicher Cron für die Erinnerung.

alter table public.editions add column reminder_sent_at timestamptz;

create function public.new_edition(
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
  return new_id;
end $$;

revoke all on function public.new_edition(uuid, text, text, date, date, boolean) from public, anon;
grant execute on function public.new_edition(uuid, text, text, date, date, boolean) to authenticated;

-- Täglicher Aufruf der Erinnerungs-Function. Das Geheimnis liegt im Vault (nicht im Repo).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule('lomitz-reminder', '0 7 * * *', $cron$
  select net.http_post(
    url := 'https://pfoyyhgxpkjibhuoexiu.supabase.co/functions/v1/reminder',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lomitz_cron_secret')),
    body := '{}'::jsonb)
$cron$);
