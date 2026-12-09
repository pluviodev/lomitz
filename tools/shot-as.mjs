// Screenshot einer Seite als Wegwerf-Nutzer mit Rolle. Nutzer wird danach gelöscht.
// Aufruf: node --env-file=.env.test.local tools/shot-as.mjs <participant|helper|admin> <url> <shot.png> [setup.mjs]
// setup.mjs (optional) exportiert default async (service, userId) => cleanupFn – z. B. Test-Anmeldung anlegen.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [role, url, shot, setup] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
const o = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, o);
const stamp = Date.now();
const email = `lomitz-shot-${role}-${stamp}@example.com`;
const password = `P-${stamp}-${Math.random().toString(36).slice(2)}`;
const { data: u, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: `Testi ${role}` } });
if (error) throw error;
const id = u.user.id;
const preload = join(tmpdir(), `lomitz-preload-${stamp}.js`);
let cleanup = async () => {};
let code = 1;
try {
  if (role !== 'participant') await svc.from('profiles').update({ role }).eq('id', id);
  if (setup) cleanup = (await (await import(pathToFileURL(setup).href)).default(svc, id)) ?? cleanup;
  const c = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, o);
  const { data: s, error: e2 } = await c.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
  writeFileSync(preload, `localStorage.setItem(${JSON.stringify(`sb-${ref}-auth-token`)}, ${JSON.stringify(JSON.stringify(s.session))});`);
  const out = execFileSync('node', ['tools/smoke.mjs', url], {
    env: { ...process.env, SMOKE_PRELOAD: preload, SMOKE_SHOT: shot, SMOKE_MOBILE: process.env.SMOKE_MOBILE ?? '' }, encoding: 'utf8',
  });
  console.log(out.split('\n').filter((l, i, a) => i >= a.length - 30 || l.startsWith('MOBILE')).join('\n'));
  code = 0;
} catch (e) {
  console.log(String(e.stdout ?? e));
} finally {
  await cleanup();
  await svc.from('mail_log').delete().eq('to_profile_id', id);
  await svc.auth.admin.deleteUser(id);
  rmSync(preload, { force: true });
}
process.exit(code);
