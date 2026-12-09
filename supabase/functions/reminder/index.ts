import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { berlinDate } from '../../../src/lib/core/admission.ts';
import { reminderDue } from '../../../src/lib/core/deadlines.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

const CRON_SECRET = Deno.env.get('CRON_SECRET');

serve(async (req) => {
  const fromCron = !!CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET;
  let editionId: string | null = null;
  if (!fromCron) {
    const me = await caller(req);
    if (!me || me.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const b = await req.json().catch(() => ({}));
    if (typeof b.edition_id === 'string') editionId = b.edition_id;
  }

  const q = service.from('editions').select('*');
  const { data: ed } = await (editionId ? q.eq('id', editionId) : q.eq('is_active', true)).maybeSingle();
  if (!ed) return json({ error: 'not_found' }, 404);
  const edition = ed as EditionCore & { id: string; reminder_days_before: number; reminder_sent_at: string | null };
  if (!reminderDue(berlinDate(new Date().toISOString()), edition)) return json({ ok: true, due: false });

  // Erst markieren, dann senden: ein zweiter Lauf parallel schickt nichts doppelt.
  const { data: claimed } = await service.from('editions').update({ reminder_sent_at: new Date().toISOString() })
    .eq('id', edition.id).is('reminder_sent_at', null).select('id');
  if (!claimed?.length) return json({ ok: true, due: false });

  const { data } = await service.from('registrations')
    .select('profile_id, amount, profiles(name, email)').eq('edition_id', edition.id).eq('status', 'confirmed');
  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const r of (data ?? []) as unknown as { profile_id: string; amount: number | null; profiles: { name: string; email: string } }[]) {
    const m = buildMail('reminder', edition.mail_templates,
      mailVars(edition, { name: r.profiles.name, amount: Number(r.amount ?? edition.price_regular), portalLink: SITE_URL }));
    counts[await sendAndLog({ editionId: edition.id, kind: 'reminder', toProfileId: r.profile_id, to: r.profiles.email, subject: m.subject, text: m.text })]++;
  }
  return json({ ok: true, due: true, total: data?.length ?? 0, ...counts });
});
