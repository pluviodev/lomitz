import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog, type SendResult } from '../_shared/send.ts';
import { freeSeats, nextFromWaitlist } from '../../../src/lib/core/admission.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore, RegCore } from '../../../src/lib/core/types.ts';

const ALLOWED = ['registered', 'confirmed', 'waitlist'] as const;
type Target = typeof ALLOWED[number];

serve(async (req) => {
  const me = await caller(req);
  if (!me || me.role !== 'admin') return json({ error: 'forbidden' }, 403);
  const { registration_id, status: wanted, resend } = await req.json().catch(() => ({}));
  if (resend !== true && !ALLOWED.includes(wanted)) return json({ error: 'bad_status' }, 400);
  const { data: reg } = await service.from('registrations')
    .select('id, status, edition_id, profile_id, amount, committed_at, profiles(name, email)').eq('id', registration_id).maybeSingle();
  if (!reg) return json({ error: 'not_found' }, 404);
  const status = resend === true ? reg.status : wanted;
  if (!ALLOWED.includes(status)) return json({ error: 'bad_status' }, 400);
  const { data: ed } = await service.from('editions').select('*').eq('id', reg.edition_id).single();
  const edition = ed as EditionCore & { id: string };

  let mail: SendResult | 'none' = 'none';
  if (reg.status !== status || resend === true) {
    if (reg.status !== status) {
      // Von Hand gesetzt: keine Frist mehr; Warteliste reiht sich nach Zeitpunkt ein.
      const { error } = await service.from('registrations').update({
        status, cancelled_at: null, reserved_until: null,
        committed_at: status === 'registered' ? null : reg.committed_at ?? new Date().toISOString(),
      }).eq('id', reg.id);
      if (error) throw error;
    }
    if (status === 'confirmed' || status === 'waitlist') {
      const p = reg.profiles as unknown as { name: string; email: string };
      const m = buildMail(status as Exclude<Target, 'registered'>, edition.mail_templates,
        mailVars(edition, { name: p.name, amount: Number(reg.amount ?? edition.price_regular), portalLink: SITE_URL }));
      mail = await sendAndLog({
        editionId: edition.id, kind: status, toProfileId: reg.profile_id, to: p.email, subject: m.subject, text: m.text,
      });
    }
  }

  const { data: all } = await service.from('registrations')
    .select('id, status, is_orga, is_returning, registered_at').eq('edition_id', reg.edition_id);
  const regs = (all ?? []) as RegCore[];
  return json({ ok: true, mail, free: freeSeats(regs, edition), suggestion: nextFromWaitlist(regs, edition)?.id ?? null });
});
