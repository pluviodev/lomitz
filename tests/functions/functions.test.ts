// Läuft gegen das echte Projekt und die AKTIVE Ausgabe; legt nur Test-Daten an (@example.com) und räumt auf.
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_URL!;
const pub = process.env.SUPABASE_PUBLISHABLE_KEY!;
const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const code = `fntest${stamp}`;
const mail = (n: string) => `lomitz-fn-${n}-${stamp}@example.com`;
let editionId = '';
let inviteId = '';

async function fn(name: string, body: object, token = pub) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: pub, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function profileId(email: string): Promise<string | null> {
  const { data } = await service.from('profiles').select('id').eq('email', email).maybeSingle();
  return data?.id ?? null;
}

async function login(email: string, role: 'participant' | 'admin'): Promise<string> {
  const password = `P-${stamp}-${Math.random().toString(36).slice(2)}`;
  let id = await profileId(email);
  if (!id) {
    const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Test Admin' } });
    if (error) throw error;
    id = data.user!.id;
  } else {
    await service.auth.admin.updateUserById(id, { password });
  }
  if (role === 'admin') await service.from('profiles').update({ role: 'admin' }).eq('id', id);
  const c = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session!.access_token;
}

beforeAll(async () => {
  const { data: ed } = await service.from('editions').select('id').eq('is_active', true).single();
  editionId = ed!.id;
  const { data: inv, error } = await service.from('invites')
    .insert({ edition_id: editionId, code, label: 'TEST', kind: 'returning', max_uses: 1 }).select('id').single();
  if (error) throw error;
  inviteId = inv.id;
});

afterAll(async () => {
  for (const n of ['a', 'b', 'admin']) {
    const id = await profileId(mail(n));
    if (id) {
      await service.from('mail_log').delete().eq('to_profile_id', id);
      await service.auth.admin.deleteUser(id);
    }
  }
  if (inviteId) await service.from('invites').delete().eq('id', inviteId);
});

describe('register', () => {
  it('unbekannter Code → invalid', async () => {
    expect((await fn('register', { action: 'info', code: 'gibtsnichtgibtsnicht' })).body).toEqual({ status: 'invalid' });
  });
  it('info liefert Ausgabe und Fragen', async () => {
    const r = await fn('register', { action: 'info', code });
    expect(r.body.status).toBe('ok');
    expect(r.body.edition.title).toBeTruthy();
    expect(r.body.questions.map((q: { key: string }) => q.key)).toContain('children');
  });
  it('Pflichtfelder fehlen → errors', async () => {
    const r = await fn('register', { action: 'submit', code, name: '', email: 'kaputt', answers: {} });
    expect(r.body.status).toBe('errors');
    expect(Object.keys(r.body.errors).sort()).toEqual(['children', 'email', 'name']);
  });
  it('gültig → Anmeldung angelegt, Stammgast, Betrag, keine echte Mail', async () => {
    const r = await fn('register', { action: 'submit', code, name: 'Test A', email: mail('a'), answers: { children: 'keins', notes: 'Laktose' } });
    expect(r.body).toEqual({ status: 'ok', mail: 'skipped' });
    const id = await profileId(mail('a'));
    const { data: reg } = await service.from('registrations').select('status, is_returning, amount, answers').eq('profile_id', id!).single();
    expect(reg).toMatchObject({ status: 'registered', is_returning: true, answers: { children: 'keins', notes: 'Laktose' } });
    expect(Number(reg!.amount)).toBeGreaterThan(0);
    const { data: inv } = await service.from('invites').select('use_count').eq('id', inviteId).single();
    expect(inv!.use_count).toBe(1);
  });
  it('Link aufgebraucht → invalid, kein Account angelegt', async () => {
    const r = await fn('register', { action: 'submit', code, name: 'Test B', email: mail('b'), answers: { children: 'keins' } });
    expect(r.body).toEqual({ status: 'invalid' });
    expect(await profileId(mail('b'))).toBeNull();
  });
  it('Orga-Link: läuft wie alle (vorangemeldet), als Orga markiert, Rolle Orga-Helfer', async () => {
    const orgaCode = `fnorga${stamp}`;
    const { data: inv } = await service.from('invites')
      .insert({ edition_id: editionId, code: orgaCode, label: 'TEST ORGA', kind: 'orga' }).select('id').single();
    try {
      const r = await fn('register', { action: 'submit', code: orgaCode, name: 'Test Orga', email: mail('b'), answers: { children: 'keins' } });
      expect(r.body).toEqual({ status: 'ok', mail: 'skipped' });
      const id = (await profileId(mail('b')))!;
      const { data: reg } = await service.from('registrations').select('is_orga, is_returning, status').eq('profile_id', id).single();
      expect(reg).toEqual({ is_orga: true, is_returning: false, status: 'registered' });
      const { data: prof } = await service.from('profiles').select('role').eq('id', id).single();
      expect(prof!.role).toBe('helper');
      const { data: log } = await service.from('mail_log').select('kind').eq('to_profile_id', id);
      expect(log!.map((l) => l.kind)).toEqual(['registered']);
    } finally {
      await service.from('invites').delete().eq('id', inv!.id);
    }
  });
  it('gleiche Mail nochmal → already', async () => {
    await service.from('invites').update({ max_uses: 5 }).eq('id', inviteId);
    const r = await fn('register', { action: 'submit', code, name: 'Test A', email: mail('a'), answers: { children: 'keins' } });
    expect(r.body).toEqual({ status: 'already' });
  });
});

describe('set-status', () => {
  it('Teilnehmer darf nicht', async () => {
    const token = await login(mail('a'), 'participant');
    const { data: reg } = await service.from('registrations').select('id').eq('profile_id', (await profileId(mail('a')))!).single();
    const r = await fn('set-status', { registration_id: reg!.id, status: 'confirmed' }, token);
    expect(r.status).toBe(403);
  });
  it('Admin sagt zu → Status, Mail protokolliert (Testadresse), freie Plätze', async () => {
    const token = await login(mail('admin'), 'admin');
    const { data: reg } = await service.from('registrations').select('id').eq('profile_id', (await profileId(mail('a')))!).single();
    const r = await fn('set-status', { registration_id: reg!.id, status: 'confirmed' }, token);
    expect(r.body).toMatchObject({ ok: true, mail: 'skipped' });
    expect(typeof r.body.free).toBe('number');
    const { data: after } = await service.from('registrations').select('status').eq('id', reg!.id).single();
    expect(after!.status).toBe('confirmed');
    const { data: log } = await service.from('mail_log').select('kind, error').eq('to_profile_id', (await profileId(mail('a')))!);
    expect(log!.map((l) => l.kind).sort()).toEqual(['confirmed', 'registered']);
  });
  it('ungültiger Status → 400', async () => {
    const token = await login(mail('admin'), 'admin');
    const r = await fn('set-status', { registration_id: 'x', status: 'cancelled' }, token);
    expect(r.status).toBe(400);
  });
});

describe('delete-account', () => {
  it('ohne Login → 401', async () => {
    expect((await fn('delete-account', {})).status).toBe(401);
  });
  it('löscht eigenen Account samt Anmeldung', async () => {
    const id = (await profileId(mail('a')))!;
    const token = await login(mail('a'), 'participant');
    await service.from('mail_log').delete().eq('to_profile_id', id);
    expect((await fn('delete-account', {}, token)).body).toEqual({ ok: true });
    expect(await profileId(mail('a'))).toBeNull();
    const { data } = await service.from('registrations').select('id').eq('profile_id', id);
    expect(data).toEqual([]);
  });
});

describe('bgg', () => {
  it('ohne Login → 401', async () => {
    expect((await fn('bgg', { action: 'status' })).status).toBe(401);
  });
  it('mit Login: status; ohne Token 503, mit Token echte Daten', async () => {
    const token = await login(mail('admin'), 'admin');
    const st = await fn('bgg', { action: 'status' }, token);
    expect(typeof st.body.available).toBe('boolean');
    const r = await fn('bgg', { action: 'thing', bgg_id: 13 }, token);
    if (!st.body.available) {
      expect(r.status).toBe(503);
    } else {
      expect(r.body.game.name.toUpperCase()).toContain('CATAN');
      expect(r.body.game.min_players).toBe(3);
      const s = await fn('bgg', { action: 'search', q: 'Cascadia' }, token);
      expect(s.body.hits.length).toBeGreaterThan(0);
    }
  });
});

describe('broadcast', () => {
  let testEdition = '';
  afterAll(async () => {
    if (testEdition) await service.from('editions').delete().eq('id', testEdition);
  });

  it('ohne Admin → 403', async () => {
    expect((await fn('broadcast', { group: 'all', subject: 'x', text: 'y' })).status).toBe(403);
  });
  it('prüft Gruppe und Inhalt', async () => {
    const token = await login(mail('admin'), 'admin');
    expect((await fn('broadcast', { group: 'quatsch', subject: 'x', text: 'y' }, token)).body.error).toBe('bad_group');
    expect((await fn('broadcast', { group: 'all', subject: ' ', text: 'y' }, token)).body.error).toBe('empty');
  });
  it('schickt nur an die Gruppe der Test-Ausgabe, Testadressen übersprungen, Neuigkeit angelegt', async () => {
    const token = await login(mail('admin'), 'admin');
    const { data: ed, error } = await service.from('editions')
      .insert({ slug: `bc-${stamp}`, title: 'Rundmail-Test', starts_on: '2030-05-01', ends_on: '2030-05-02' })
      .select('id').single();
    if (error) throw error;
    testEdition = ed.id;
    const me = (await profileId(mail('admin')))!;
    await service.from('registrations').insert({ edition_id: testEdition, profile_id: me, status: 'confirmed' });

    const r = await fn('broadcast', {
      edition_id: testEdition, group: 'confirmed', subject: 'Hallo {name}', text: 'Moin {name}, bis {zeitraum}!', as_news: true,
    }, token);
    expect(r.body).toEqual({ ok: true, total: 1, sent: 0, failed: 0, skipped: 1 });

    const w = await fn('broadcast', { edition_id: testEdition, group: 'waitlist', subject: 'x', text: 'y' }, token);
    expect(w.body.total).toBe(0);

    const { data: news } = await service.from('news').select('title, body_md').eq('edition_id', testEdition);
    expect(news).toEqual([{ title: 'Hallo zusammen', body_md: 'Moin zusammen, bis 1.–2. Mai 2030!' }]);
    const { data: log } = await service.from('mail_log').select('kind, subject').eq('edition_id', testEdition);
    expect(log).toEqual([{ kind: 'broadcast', subject: 'Hallo Test Admin' }]);
  });
});

describe('reminder', () => {
  let testEdition = '';
  afterAll(async () => {
    if (testEdition) await service.from('editions').delete().eq('id', testEdition);
  });
  const isoIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

  it('ohne Geheimnis und ohne Admin → 403', async () => {
    expect((await fn('reminder', {})).status).toBe(403);
  });
  it('fällige Ausgabe: einmal an alle „dabei“, beim zweiten Mal nicht mehr', async () => {
    const token = await login(mail('admin'), 'admin');
    const { data: ed, error } = await service.from('editions')
      .insert({ slug: `rem-${stamp}`, title: 'Erinnerungs-Test', starts_on: isoIn(3), ends_on: isoIn(4), reminder_days_before: 7 })
      .select('id').single();
    if (error) throw error;
    testEdition = ed.id;
    const me = (await profileId(mail('admin')))!;
    await service.from('registrations').insert({ edition_id: testEdition, profile_id: me, status: 'confirmed' });

    const r1 = await fn('reminder', { edition_id: testEdition }, token);
    expect(r1.body).toEqual({ ok: true, due: true, total: 1, sent: 0, failed: 0, skipped: 1 });
    const r2 = await fn('reminder', { edition_id: testEdition }, token);
    expect(r2.body).toEqual({ ok: true, due: false });
    const { data: log } = await service.from('mail_log').select('kind').eq('edition_id', testEdition);
    expect(log).toEqual([{ kind: 'reminder' }]);
  });
});

describe('set-status resend', () => {
  it('schickt die Mail zum aktuellen Status erneut', async () => {
    const token = await login(mail('admin'), 'admin');
    const { data: ed } = await service.from('editions')
      .insert({ slug: `rs-${stamp}`, title: 'Resend-Test', starts_on: '2030-06-01', ends_on: '2030-06-02' }).select('id').single();
    const me = (await profileId(mail('admin')))!;
    const { data: reg } = await service.from('registrations')
      .insert({ edition_id: ed!.id, profile_id: me, status: 'confirmed' }).select('id').single();
    const r = await fn('set-status', { registration_id: reg!.id, resend: true }, token);
    expect(r.body).toMatchObject({ ok: true, mail: 'skipped' });
    const { data: log } = await service.from('mail_log').select('kind').eq('edition_id', ed!.id);
    expect(log).toEqual([{ kind: 'confirmed' }]);
    await service.from('editions').delete().eq('id', ed!.id);
  });
});
