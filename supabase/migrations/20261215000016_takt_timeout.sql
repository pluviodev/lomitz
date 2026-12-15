-- Takt-Aufruf wartete nur 5 s (pg_net-Standard) – bei Kaltstart oder vielen Freischalt-Mails zu kurz.
select cron.unschedule('lomitz-admission');
select cron.schedule('lomitz-admission', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://pfoyyhgxpkjibhuoexiu.supabase.co/functions/v1/admission',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lomitz_cron_secret')),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 120000)
$cron$);
