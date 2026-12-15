import { json, serve } from '../_shared/http.ts';
import { service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { validateInvite } from '../../../src/lib/core/invite.ts';
import { buildQuestions, priceCategoryFrom, validateAnswers } from '../../../src/lib/core/form.ts';
import { amountFor } from '../../../src/lib/core/money.ts';
import { openingText } from '../../../src/lib/core/commitment.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

type Edition = EditionCore & { id: string; is_active: boolean };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function load(code: unknown) {
  if (typeof code !== 'string' || code.length < 10 || code.length > 64) return null;
  const { data: inv } = await service.from('invites')
    .select('id, disabled, max_uses, use_count, kind, edition_id, opens_at').eq('code', code).maybeSingle();
  if (!inv) return null;
  const { data: ed } = await service.from('editions').select('*').eq('id', inv.edition_id).maybeSingle();
  return { inv, ed: ed as Edition | null };
}

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const found = await load(body.code);
  const check = validateInvite(found ? { ...found.inv, edition_active: !!found.ed?.is_active } : null);
  if (!check.ok || !found?.ed) return json({ status: 'invalid' });
  const ed = found.ed;
  const questions = buildQuestions(ed.form_config, ed);

  if (body.action === 'info') {
    return json({
      status: 'ok',
      edition: {
        title: ed.title, starts_on: ed.starts_on, ends_on: ed.ends_on, location: ed.location,
        price_regular: ed.price_regular, price_reduced: ed.price_reduced, reduced_label: ed.reduced_label,
      },
      questions,
    });
  }

  const name = String(body.name ?? '').trim().slice(0, 80);
  const email = String(body.email ?? '').trim().toLowerCase();
  const { answers, errors } = validateAnswers(questions, (body.answers ?? {}) as Record<string, unknown>);
  if (!name) errors.name = 'Bitte gib deinen Namen an';
  if (!EMAIL_RE.test(email)) errors.email = 'Bitte gib eine gültige Mail-Adresse an';
  if (Object.keys(errors).length) return json({ status: 'errors', errors });

  let { data: prof } = await service.from('profiles').select('id, name').eq('email', email).maybeSingle();
  let created = false;
  if (!prof) {
    const { data, error } = await service.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name } });
    if (error) throw error;
    created = true;
    prof = { id: data.user!.id, name };
  }

  const category = priceCategoryFrom(answers);
  const { error: rpcErr } = await service.rpc('register_participant', {
    p_code: body.code, p_profile: prof.id, p_answers: answers,
    p_price_category: category, p_amount: amountFor(category, ed),
  });
  if (rpcErr) {
    if (created) await service.auth.admin.deleteUser(prof.id);
    if (rpcErr.message.includes('already_registered')) return json({ status: 'already' });
    if (rpcErr.message.includes('invite_invalid')) return json({ status: 'invalid' });
    throw rpcErr;
  }

  const { data: link, error: linkErr } = await service.auth.admin.generateLink({ type: 'magiclink', email });
  const loginLink = linkErr || !link?.properties?.hashed_token
    ? SITE_URL
    : `${SITE_URL}?token_hash=${link.properties.hashed_token}&type=magiclink`;
  // Orga-Team-Link macht zum Orga-Helfer (Admins bleiben Admin).
  if (found.inv.kind === 'orga') {
    await service.from('profiles').update({ role: 'helper' }).eq('id', prof.id).eq('role', 'participant');
  }

  // Alle Links (auch Orga-Team) sind erst eine Vorab-Anmeldung.
  const mail = buildMail('registered', ed.mail_templates, mailVars(ed, {
    name: prof.name || name, amount: amountFor(category, ed), loginLink, portalLink: SITE_URL,
    opening: openingText(found.inv.opens_at, new Date()),
  }));
  const sent = await sendAndLog({
    editionId: ed.id, kind: 'registered', toProfileId: prof.id, to: email, subject: mail.subject, text: mail.text,
  });
  return json({ status: 'ok', mail: sent });
});
