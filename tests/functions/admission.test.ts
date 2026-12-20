// M6: Vorab-Anmeldung → „Ich bin wirklich dabei“ → Eckdaten. Läuft gegen das echte Projekt und die AKTIVE Ausgabe;
// nur Test-Daten (@example.com, TEST-Link, TEST-Dienst) und räumt auf.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_URL!;
const pub = process.env.SUPABASE_PUBLISHABLE_KEY!;
const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const code = `fnm6${stamp}`;
const mail = (n: string) => `lomitz-m6-${n}-${stamp}@example.com`;
let ed: { id: string; starts_on: string; ends_on: string };
let inviteId = '';
let dutyId = '';
const tokens: Record<string, string> = {};
const clients: Record<string, SupabaseClient> = {};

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

async function login(n: string, role: 'participant' | 'admin' = 'participant') {
  const email = mail(n);
  const password = `P-${stamp}-${Math.random().toString(36).slice(2)}`;
  let id = await profileId(email);
  if (!id) {
    const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: `Test ${n}` } });
    if (error) throw error;
    id = data.user!.id;
  } else {
    await service.auth.admin.updateUserById(id, { password });
  }
  if (role === 'admin') await service.from('profiles').update({ role: 'admin' }).eq('id', id);
  const c = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  tokens[n] = data.session!.access_token;
  clients[n] = c;
}

async function reg(n: string) {
  const { data } = await service.from('registrations').select('*').eq('profile_id', (await profileId(mail(n)))!).single();
  return data!;
}

async function kinds(n: string): Promise<string[]> {
  const { data } = await service.from('mail_log').select('kind').eq('to_profile_id', (await profileId(mail(n)))!);
  return (data ?? []).map((l) => l.kind).sort();
}

async function addGame(n: string, name: string) {
  const r = await reg(n);
  const { data: cg, error } = await clients[n].from('collection_games').insert({ profile_id: r.profile_id, free_name: name }).select('id').single();
  if (error) throw error;
  const { error: e2 } = await clients[n].from('brought_games').insert({ registration_id: r.id, collection_id: cg.id });
  if (e2) throw e2;
}

function allDays(choice: string | null): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (let t = Date.parse(ed.starts_on); t <= Date.parse(ed.ends_on); t += 86_400_000) out[new Date(t).toISOString().slice(0, 10)] = null;
  out[ed.starts_on] = choice;
  return out;
}

beforeAll(async () => {
  const { data } = await service.from('editions').select('id, starts_on, ends_on').eq('is_active', true).single();
  ed = data!;
  const { data: inv, error } = await service.from('invites').insert({
    edition_id: ed.id, code, label: 'TEST M6', kind: 'normal', max_uses: 5,
    opens_at: new Date(Date.now() + 3_600_000).toISOString(),
  }).select('id').single();
  if (error) throw error;
  inviteId = inv.id;
  const { data: du } = await service.from('duties').insert({ edition_id: ed.id, name: 'TEST Kochen', sort: 999 }).select('id').single();
  dutyId = du!.id;
  for (const n of ['c', 'd', 'e', 'f']) {
    const r = await fn('register', { action: 'submit', code, name: `Test ${n}`, email: mail(n), answers: { children: 'keins' } });
    expect(r.body.status).toBe('ok');
    await login(n);
  }
  await login('admin', 'admin');
});

afterAll(async () => {
  for (const n of ['c', 'd', 'e', 'f', 'admin']) {
    const id = await profileId(mail(n));
    if (id) {
      await service.from('mail_log').delete().eq('to_profile_id', id);
      await service.auth.admin.deleteUser(id);
    }
  }
  if (dutyId) await service.from('duties').delete().eq('id', dutyId);
  if (inviteId) await service.from('invites').delete().eq('id', inviteId);
});

describe('verbindliche Anmeldung', () => {
  it('Vorab-Anmeldung: Status vorangemeldet, eigene Freischaltung lesbar', async () => {
    expect((await reg('c')).status).toBe('registered');
    const { data } = await clients.c.from('my_opening').select('opens_at');
    expect(data).toHaveLength(1);
    expect(data![0].opens_at).toBeTruthy();
  });
  it('Eckdaten schon vorab speicherbar, Status bleibt vorangemeldet', async () => {
    await addGame('f', 'TEST Spiel F');
    const r = await fn('admission', { action: 'details', arrival: ed.starts_on, departure: ed.ends_on, choices: allDays(dutyId), ride_mode: 'self' }, tokens.f);
    expect(r.body).toEqual({ ok: true, confirmed_now: false, mail: 'none' });
    expect((await reg('f')).status).toBe('registered');
  });
  it('vor der Freischaltung → not_open', async () => {
    expect((await fn('admission', { action: 'commit' }, tokens.c)).body).toEqual({ error: 'not_open' });
  });
  it('ohne Login → 403', async () => {
    expect((await fn('admission', { action: 'commit' })).status).toBe(403);
  });
  it('nach der Freischaltung: Platz eine Woche reserviert, zweiter Klick ändert nichts', async () => {
    await service.from('invites').update({ opens_at: new Date(Date.now() - 60_000).toISOString() }).eq('id', inviteId);
    const r = await fn('admission', { action: 'commit' }, tokens.c);
    expect(r.body).toMatchObject({ ok: true, status: 'reserved', mail: 'skipped' });
    const hours = (Date.parse(r.body.reserved_until) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(167.9);
    expect(hours).toBeLessThanOrEqual(168);
    expect((await fn('admission', { action: 'commit' }, tokens.c)).body).toMatchObject({ ok: true, status: 'reserved', mail: 'none' });
  });
  it('Frist und Status kann man nicht selbst setzen', async () => {
    const r = await reg('c');
    const a = await clients.c.from('registrations').update({ reserved_until: '2030-01-01T00:00:00Z' }).eq('id', r.id);
    expect(a.error?.code).toBe('42501');
    const b = await clients.c.from('registrations').update({ status: 'confirmed' }).eq('id', r.id);
    expect(b.error?.code).toBe('42501');
  });
  it('Eckdaten ohne Spiel → no_game, ohne Wahl für jeden Tag → missing_day', async () => {
    const body = { action: 'details', arrival: ed.starts_on, departure: ed.ends_on, choices: allDays(dutyId), ride_mode: 'self' };
    expect((await fn('admission', body, tokens.c)).body).toEqual({ error: 'no_game' });
    await addGame('c', 'TEST Spiel C');
    expect((await fn('admission', { ...body, choices: { [ed.starts_on]: dutyId } }, tokens.c)).body).toEqual({ error: 'missing_day' });
  });
  it('Dienst an einem Tag, an dem er nicht angeboten wird → bad_duty', async () => {
    await service.from('duties').update({ days: [ed.ends_on] }).eq('id', dutyId);
    const r = await fn('admission', { action: 'details', arrival: ed.starts_on, departure: ed.ends_on, choices: allDays(dutyId), ride_mode: 'self' }, tokens.c);
    await service.from('duties').update({ days: null }).eq('id', dutyId);
    expect(r.body).toEqual({ error: 'bad_duty' });
  });
  it('vollständige Eckdaten → dabei, Zusage-Mail mit Kontodaten', async () => {
    const r = await fn('admission', { action: 'details', arrival: ed.starts_on, departure: ed.ends_on, choices: allDays(dutyId), ride_mode: 'self' }, tokens.c);
    expect(r.body).toEqual({ ok: true, confirmed_now: true, mail: 'skipped' });
    const after = await reg('c');
    expect(after).toMatchObject({ status: 'confirmed', arrival_day: ed.starts_on, departure_day: ed.ends_on, reserved_until: null });
    expect(after.details_done_at).toBeTruthy();
    expect(await kinds('c')).toEqual(['confirmed', 'registered', 'reserved']);
  });
  it('Eckdaten vorab da → beim Klick sofort dabei', async () => {
    const r = await fn('admission', { action: 'commit' }, tokens.f);
    expect(r.body).toMatchObject({ ok: true, status: 'confirmed', mail: 'skipped' });
    expect(await kinds('f')).toEqual(['confirmed', 'registered']);
  });
  it('Eckdaten ändern geht weiter, ohne neue Mail', async () => {
    const r = await fn('admission', { action: 'details', arrival: ed.starts_on, departure: ed.ends_on, choices: allDays(dutyId), ride_mode: 'self' }, tokens.c);
    expect(r.body).toEqual({ ok: true, confirmed_now: false, mail: 'none' });
  });
  it('reserviert ohne Eckdaten', async () => {
    expect((await fn('admission', { action: 'commit' }, tokens.d)).body).toMatchObject({ status: 'reserved' });
    await addGame('d', 'TEST Spiel D');
  });
  it('Spiele-Pool: andere sehen nur Spiele von „Dabei“', async () => {
    const { data } = await clients.e.from('pool_games').select('free_name').like('free_name', 'TEST Spiel%');
    expect(data!.map((g) => g.free_name).sort()).toEqual(['TEST Spiel C', 'TEST Spiel F']);
    const { data: own } = await clients.d.from('pool_games').select('free_name').like('free_name', 'TEST Spiel%');
    expect(own!.map((g) => g.free_name).sort()).toEqual(['TEST Spiel C', 'TEST Spiel D', 'TEST Spiel F']);
  });
  it('Takt: Frist abgelaufen → verfallen + Mail; Freischalt-Mail an Vorangemeldete; nur Admin/Cron', async () => {
    expect((await fn('admission', { action: 'tick' }, tokens.c)).status).toBe(403);
    await service.from('registrations').update({ reserved_until: new Date(Date.now() - 1000).toISOString() }).eq('id', (await reg('d')).id);
    const r = await fn('admission', { action: 'tick' }, tokens.admin);
    expect(r.body.ok).toBe(true);
    expect((await reg('d')).status).toBe('expired');
    expect(await kinds('d')).toContain('expired');
    expect(await kinds('e')).toContain('open');
    const { data: inv } = await service.from('invites').select('open_mail_sent_at').eq('id', inviteId).single();
    expect(inv!.open_mail_sent_at).toBeTruthy();
  });
  it('Orga: reserviert ohne Frist, Takt lässt den Platz stehen', async () => {
    await service.from('registrations').update({ is_orga: true }).eq('id', (await reg('e')).id);
    const r = await fn('admission', { action: 'commit' }, tokens.e);
    expect(r.body).toMatchObject({ ok: true, status: 'reserved', reserved_until: null });
    await fn('admission', { action: 'tick' }, tokens.admin);
    expect((await reg('e')).status).toBe('reserved');
  });
  it('Freischaltung in die Zukunft verschoben → Mail geht später erneut', async () => {
    await service.from('invites').update({ opens_at: new Date(Date.now() + 3_600_000).toISOString() }).eq('id', inviteId);
    const { data: inv } = await service.from('invites').select('open_mail_sent_at').eq('id', inviteId).single();
    expect(inv!.open_mail_sent_at).toBeNull();
  });
});
