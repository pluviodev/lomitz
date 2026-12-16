import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog, type SendResult } from '../_shared/send.ts';
import { formatDateTime } from '../../../src/lib/core/dates.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore, MailKind } from '../../../src/lib/core/types.ts';

// Verbindliche Anmeldung (M6): „Ich bin wirklich dabei“, Eckdaten, Takt (Cron alle 5 Min).
const CRON_SECRET = Deno.env.get('CRON_SECRET');
const RPC_ERRORS = ['not_open', 'not_registered', 'not_allowed', 'expired', 'bad_days', 'no_game', 'missing_day', 'bad_duty', 'bad_ride', 'ride_taken', 'no_edition'];

async function mailTo(registrationId: string, kind: MailKind): Promise<SendResult> {
  const { data: r } = await service.from('registrations')
    .select('id, edition_id, profile_id, amount, reserved_until, profiles(name, email)').eq('id', registrationId).single();
  const { data: ed } = await service.from('editions').select('*').eq('id', r!.edition_id).single();
  const e = ed as EditionCore & { id: string };
  const p = r!.profiles as unknown as { name: string; email: string };
  const m = buildMail(kind, e.mail_templates, mailVars(e, {
    name: p.name, amount: Number(r!.amount ?? e.price_regular), portalLink: SITE_URL,
    // ohne Frist (Orga): kein Datum und keine Verfall-Drohung
    deadline: r!.reserved_until ? `${formatDateTime(r!.reserved_until)} Uhr` : 'zum Wochenende (als Orga hast du keine Frist)',
  }));
  if (!r!.reserved_until) m.text = m.text.replace(/ ?Sonst verfällt der Platz[^.]*\./, '');
  return sendAndLog({ editionId: e.id, kind, toProfileId: r!.profile_id, to: p.email, subject: m.subject, text: m.text });
}

async function myRegId(profileId: string): Promise<string | null> {
  const { data: ed } = await service.from('editions').select('id').eq('is_active', true).single();
  const { data: reg } = await service.from('registrations').select('id').eq('profile_id', profileId).eq('edition_id', ed!.id).maybeSingle();
  return reg?.id ?? null;
}

function rpcError(message: string) {
  const code = RPC_ERRORS.find((c) => message.includes(c));
  if (!code) throw new Error(message);
  return json({ error: code });
}

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const fromCron = !!CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET;
  const me = fromCron ? null : await caller(req);

  if (body.action === 'tick') {
    if (!fromCron && me?.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const { data, error } = await service.rpc('admission_tick');
    if (error) throw error;
    const counts = { sent: 0, failed: 0, skipped: 0 };
    // Pakete zu 5 parallel: 50 Freischalt-Mails sollen nicht nacheinander eine Minute dauern
    const list = (data ?? []) as { kind: MailKind; registration_id: string }[];
    for (let i = 0; i < list.length; i += 5) {
      const res = await Promise.all(list.slice(i, i + 5).map((m) => mailTo(m.registration_id, m.kind)));
      for (const r of res) counts[r]++;
    }
    return json({ ok: true, ...counts });
  }

  if (!me) return json({ error: 'forbidden' }, 403);

  if (body.action === 'commit') {
    const { data, error } = await service.rpc('commit_registration', { p_profile: me.id });
    if (error) return rpcError(error.message);
    const res = data as { status: string; changed: boolean; reserved_until: string | null };
    let mail: SendResult | 'none' = 'none';
    const regId = await myRegId(me.id);
    // Eckdaten vorab schon da → direkt „dabei“ (Mail mit Kontodaten)
    if (res.changed && regId && ['reserved', 'waitlist', 'confirmed'].includes(res.status)) mail = await mailTo(regId, res.status as MailKind);
    return json({ ok: true, status: res.status, reserved_until: res.reserved_until, mail });
  }

  if (body.action === 'details') {
    const choices: Record<string, string | null> = {};
    for (const [day, v] of Object.entries((body.choices ?? {}) as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) choices[day] = typeof v === 'string' && v ? v : null;
    }
    const { data, error } = await service.rpc('save_details', {
      p_profile: me.id, p_arrival: body.arrival ?? null, p_departure: body.departure ?? null, p_choices: choices,
      p_ride_mode: typeof body.ride_mode === 'string' ? body.ride_mode : null,
      p_ride_from: typeof body.ride_from === 'string' ? body.ride_from : '',
      p_ride_seats: Number.isInteger(body.ride_seats) ? body.ride_seats : null,
    });
    if (error) return rpcError(error.message);
    let mail: SendResult | 'none' = 'none';
    if ((data as { confirmed_now: boolean }).confirmed_now) {
      const regId = await myRegId(me.id);
      if (regId) mail = await mailTo(regId, 'confirmed');
    }
    return json({ ok: true, confirmed_now: (data as { confirmed_now: boolean }).confirmed_now, mail });
  }

  return json({ error: 'bad_action' }, 400);
});
