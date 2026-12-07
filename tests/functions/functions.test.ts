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
    expect(reg).toMatchObject({ status: 'registered', is_returning: true, answers: { children: 'keins', notes: 'Laktose', cooking: false } });
    expect(Number(reg!.amount)).toBeGreaterThan(0);
    const { data: inv } = await service.from('invites').select('use_count').eq('id', inviteId).single();
    expect(inv!.use_count).toBe(1);
  });
  it('Link aufgebraucht → invalid, kein Account angelegt', async () => {
    const r = await fn('register', { action: 'submit', code, name: 'Test B', email: mail('b'), answers: { children: 'keins' } });
    expect(r.body).toEqual({ status: 'invalid' });
    expect(await profileId(mail('b'))).toBeNull();
  });
  it('gleiche Mail nochmal → already', async () => {
    await service.from('invites').update({ max_uses: 5 }).eq('id', inviteId);
    const r = await fn('register', { action: 'submit', code, name: 'Test A', email: mail('a'), answers: { children: 'keins' } });
    expect(r.body).toEqual({ status: 'already' });
  });
});
