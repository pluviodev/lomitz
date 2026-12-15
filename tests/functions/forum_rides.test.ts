// Forum + Mitfahrbörse: nur „Dabei“ sieht/schreibt, Vornamen, Anfragen/Zusagen mit Plätzen, Nachrichten.
// Echtes Projekt, AKTIVE Ausgabe – nur @example.com-Nutzer, räumt auf. Läuft ein paar Sekunden.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_URL!;
const pub = process.env.SUPABASE_PUBLISHABLE_KEY!;
const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const U: Record<string, { id: string; reg: string; c: SupabaseClient }> = {};
let editionId = '';

async function user(n: string, status: string, ride: { ride_mode: string; ride_from?: string; ride_seats?: number | null }) {
  const email = `lomitz-fr-${n}-${stamp}@example.com`;
  const password = `P-${stamp}-${n}`;
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: `${n} Testnachname` } });
  if (error) throw error;
  const id = data.user!.id;
  const { data: r } = await service.from('registrations')
    .insert({ edition_id: editionId, profile_id: id, status, ride_from: '', ...ride }).select('id').single();
  const c = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: e2 } = await c.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  U[n] = { id, reg: r!.id, c };
}

beforeAll(async () => {
  const { data } = await service.from('editions').select('id').eq('is_active', true).single();
  editionId = data!.id;
  await user('Fahrer', 'confirmed', { ride_mode: 'car', ride_from: 'Hamburg', ride_seats: 1 });
  await user('Sucher', 'confirmed', { ride_mode: 'seek', ride_from: 'Hamburg' });
  await user('Zweiter', 'confirmed', { ride_mode: 'seek', ride_from: 'Lübeck' });
  await user('Vorab', 'registered', { ride_mode: 'seek', ride_from: 'Berlin' });
}, 120_000);

afterAll(async () => {
  await service.from('forum_topics').delete().like('title', `TEST ${stamp}%`);
  for (const u of Object.values(U)) await service.auth.admin.deleteUser(u.id);
}, 120_000);

describe('Forum', () => {
  let topicId = '';
  it('„Dabei“ stellt eine Frage, andere „Dabei“ antworten; Autor nur mit Vornamen', async () => {
    const { data, error } = await U.Sucher.c.from('forum_topics')
      .insert({ edition_id: editionId, author_reg: U.Sucher.reg, title: `TEST ${stamp} Beamer?` }).select('id').single();
    expect(error).toBeNull();
    topicId = data!.id;
    expect((await U.Fahrer.c.from('forum_posts').insert({ topic_id: topicId, author_reg: U.Fahrer.reg, body: 'Bringe einen mit' })).error).toBeNull();
    const { data: list } = await U.Zweiter.c.from('forum_topic_list').select('title, author, replies').eq('id', topicId).single();
    expect(list).toEqual({ title: `TEST ${stamp} Beamer?`, author: 'Sucher', replies: 1 });
    const { data: posts } = await U.Zweiter.c.from('forum_post_list').select('author, body').eq('topic_id', topicId);
    expect(posts).toEqual([{ author: 'Fahrer', body: 'Bringe einen mit' }]);
  });
  it('Vorangemeldete sehen nichts und dürfen nicht schreiben', async () => {
    expect((await U.Vorab.c.from('forum_topic_list').select('id').eq('id', topicId)).data ?? []).toHaveLength(0);
    expect((await U.Vorab.c.from('forum_topics').select('id').eq('id', topicId)).data ?? []).toHaveLength(0);
    const { error } = await U.Vorab.c.from('forum_topics').insert({ edition_id: editionId, author_reg: U.Vorab.reg, title: `TEST ${stamp} nein` });
    expect(error).not.toBeNull();
  });
  it('niemand schreibt im Namen anderer, fremde Fragen nicht änderbar', async () => {
    const { error } = await U.Zweiter.c.from('forum_posts').insert({ topic_id: topicId, author_reg: U.Fahrer.reg, body: 'fake' });
    expect(error).not.toBeNull();
    const { data } = await U.Zweiter.c.from('forum_topics').update({ done: true }).eq('id', topicId).select('id');
    expect(data ?? []).toHaveLength(0);
    const own = await U.Sucher.c.from('forum_topics').update({ done: true }).eq('id', topicId).select('done').single();
    expect(own.data?.done).toBe(true);
  });
});

describe('Mitfahren', () => {
  let reqId = '';
  it('Börse: nur „Dabei“, Vornamen, freie Plätze; Vorangemeldete sehen nichts', async () => {
    const { data } = await U.Sucher.c.from('ride_board').select('name, ride_mode, seats_free').in('reg_id', [U.Fahrer.reg, U.Vorab.reg]);
    expect(data).toEqual([{ name: 'Fahrer', ride_mode: 'car', seats_free: 1 }]);
    expect((await U.Vorab.c.from('ride_board').select('reg_id')).data ?? []).toHaveLength(0);
  });
  it('Suchender fragt an (mit Nachricht), doppelt geht nicht, Suchende untereinander nicht', async () => {
    const { data, error } = await U.Sucher.c.rpc('ride_request', { p_to: U.Fahrer.reg, p_message: 'Hallo, ab Hbf?' });
    expect(error).toBeNull();
    reqId = data as string;
    expect((await U.Sucher.c.rpc('ride_request', { p_to: U.Fahrer.reg, p_message: '' })).error?.message).toContain('exists');
    expect((await U.Sucher.c.rpc('ride_request', { p_to: U.Zweiter.reg, p_message: '' })).error?.message).toContain('bad_pair');
    const { data: mine } = await U.Fahrer.c.from('my_ride_requests').select('outgoing, other_name, status').eq('id', reqId).single();
    expect(mine).toEqual({ outgoing: false, other_name: 'Sucher', status: 'open' });
  });
  it('nur der Empfänger sagt zu; danach ist das Auto voll', async () => {
    expect((await U.Sucher.c.rpc('ride_answer', { p_request: reqId, p_status: 'accepted' })).error).not.toBeNull();
    expect((await U.Fahrer.c.rpc('ride_answer', { p_request: reqId, p_status: 'accepted' })).error).toBeNull();
    const { data } = await U.Zweiter.c.from('ride_board').select('seats_free').eq('reg_id', U.Fahrer.reg).single();
    expect(data!.seats_free).toBe(0);
    const { data: q2 } = await U.Zweiter.c.rpc('ride_request', { p_to: U.Fahrer.reg, p_message: '' });
    expect((await U.Fahrer.c.rpc('ride_answer', { p_request: q2, p_status: 'accepted' })).error?.message).toContain('full');
  });
  it('Nachrichten: nur die beiden Beteiligten', async () => {
    expect((await U.Fahrer.c.from('ride_messages').insert({ request_id: reqId, author_reg: U.Fahrer.reg, body: '8 Uhr am Hbf' })).error).toBeNull();
    const { data } = await U.Sucher.c.from('ride_message_list').select('author, body').eq('request_id', reqId).order('created_at');
    expect(data).toEqual([{ author: 'Sucher', body: 'Hallo, ab Hbf?' }, { author: 'Fahrer', body: '8 Uhr am Hbf' }]);
    expect((await U.Zweiter.c.from('ride_message_list').select('id').eq('request_id', reqId)).data ?? []).toHaveLength(0);
    expect((await U.Zweiter.c.from('ride_messages').insert({ request_id: reqId, author_reg: U.Zweiter.reg, body: 'x' })).error).not.toBeNull();
  });
  it('Anfragen nicht direkt in die Tabelle schreiben (Plätze würden umgangen)', async () => {
    const { error } = await U.Zweiter.c.from('ride_requests').insert({ from_reg: U.Zweiter.reg, to_reg: U.Fahrer.reg, status: 'accepted' });
    expect(error).not.toBeNull();
  });
});
