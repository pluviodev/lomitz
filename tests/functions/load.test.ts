// Lasttest „Ansturm“: 50 gleichzeitige „Ich bin wirklich dabei“ auf die Platzvergabe (RPC commit_registration,
// genau das, was die Function `admission` pro Klick aufruft). Ohne Einzel-Logins – Supabase bremst viele Logins
// von einer IP. Echtes Projekt, AKTIVE Ausgabe – nur @example.com-Nutzer + TEST-Link, wird komplett gelöscht.
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, it } from 'vitest';

const service = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();
const N = 50;
const ids: string[] = [];
let inviteId = '';
let freeBefore = 0;

beforeAll(async () => {
  const { data: ed } = await service.from('editions').select('id, capacity').eq('is_active', true).single();
  const { count } = await service.from('registrations').select('id', { count: 'exact', head: true })
    .eq('edition_id', ed!.id).in('status', ['reserved', 'confirmed']);
  freeBefore = ed!.capacity - (count ?? 0);
  const { data: inv, error } = await service.from('invites').insert({
    edition_id: ed!.id, code: `fnload${stamp}`, label: 'TEST Last', kind: 'normal',
    opens_at: new Date(Date.now() - 60_000).toISOString(), open_mail_sent_at: new Date().toISOString(),
  }).select('id').single();
  if (error) throw error;
  inviteId = inv.id;
  for (let i = 0; i < N; i++) {
    const { data, error: e } = await service.auth.admin.createUser({
      email: `lomitz-load-${i}-${stamp}@example.com`, email_confirm: true, user_metadata: { name: `Last ${i}` },
    });
    if (e) throw e;
    ids.push(data.user!.id);
    await service.from('registrations').insert({ edition_id: ed!.id, profile_id: data.user!.id, invite_id: inviteId });
  }
}, 300_000);

afterAll(async () => {
  for (const id of ids) {
    await service.from('mail_log').delete().eq('to_profile_id', id);
    await service.auth.admin.deleteUser(id);
  }
  if (inviteId) await service.from('invites').delete().eq('id', inviteId);
}, 300_000);

it(`${N} gleichzeitige Klicks: keine Doppelvergabe, Rest auf der Warteliste in Klick-Reihenfolge`, async () => {
  const t0 = Date.now();
  const results = await Promise.all(ids.map((id) => service.rpc('commit_registration', { p_profile: id })));
  console.log(`${N} Klicks in ${((Date.now() - t0) / 1000).toFixed(1)} s, frei vorher: ${freeBefore}`);
  expect(results.every((r) => !r.error)).toBe(true);
  const { data } = await service.from('registrations').select('status, committed_at').in('profile_id', ids);
  const got = data!.filter((r) => r.status === 'reserved');
  const wait = data!.filter((r) => r.status === 'waitlist');
  expect(got.length).toBe(Math.min(N, Math.max(0, freeBefore)));
  expect(got.length + wait.length).toBe(N);
  // Wer einen Platz hat, hat früher geklickt als alle auf der Warteliste
  if (got.length && wait.length) {
    const lastIn = Math.max(...got.map((r) => Date.parse(r.committed_at!)));
    const firstWait = Math.min(...wait.map((r) => Date.parse(r.committed_at!)));
    expect(lastIn).toBeLessThanOrEqual(firstWait);
  }
}, 120_000);
