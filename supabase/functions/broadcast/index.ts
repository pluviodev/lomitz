import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { GROUPS, recipientsFor, type Group, type RecipientRow } from '../../../src/lib/core/broadcast.ts';
import { mailVars } from '../../../src/lib/core/mail.ts';
import { renderTemplate } from '../../../src/lib/core/template.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

serve(async (req) => {
  const me = await caller(req);
  if (!me || (me.role !== 'admin' && me.role !== 'helper')) return json({ error: 'forbidden' }, 403);
  const b = await req.json().catch(() => ({}));
  const group = b.group as Group;
  const subject = String(b.subject ?? '').trim().slice(0, 200);
  const text = String(b.text ?? '').trim().slice(0, 20_000);
  if (!GROUPS.includes(group)) return json({ error: 'bad_group' }, 400);
  if (!subject || !text) return json({ error: 'empty' }, 400);

  const q = service.from('editions').select('*');
  const { data: ed } = await (typeof b.edition_id === 'string' ? q.eq('id', b.edition_id) : q.eq('is_active', true)).maybeSingle();
  if (!ed) return json({ error: 'not_found' }, 404);
  const edition = ed as EditionCore & { id: string };

  const { data } = await service.from('registrations')
    .select('profile_id, status, paid, is_orga, answers, amount, profiles(name, email, role)').eq('edition_id', edition.id);
  const list = recipientsFor(group, (data ?? []) as unknown as RecipientRow[]);

  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const r of list) {
    const vars = mailVars(edition, {
      name: r.profiles.name, amount: Number(r.amount ?? edition.price_regular), portalLink: SITE_URL,
    });
    const res = await sendAndLog({
      editionId: edition.id, kind: 'broadcast', toProfileId: r.profile_id, to: r.profiles.email,
      subject: renderTemplate(subject, vars), text: renderTemplate(text, vars),
    });
    counts[res]++;
  }

  if (b.as_news === true) {
    const vars = mailVars(edition, { name: 'zusammen', portalLink: SITE_URL });
    await service.from('news').insert({
      edition_id: edition.id, title: renderTemplate(subject, vars), body_md: renderTemplate(text, vars), author_id: me.id,
    });
  }
  return json({ ok: true, total: list.length, ...counts });
});
