// E2E: Test-Einladung → Formular im headless Browser → Anmeldung prüfen → aufräumen.
// Aufruf: node --env-file=.env.test.local tools/e2e-invite.mjs <basis-url>
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:5173/lomitz/';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const stamp = Date.now();
const code = `e2e${stamp}`;
const email = `lomitz-e2e-${stamp}@example.com`;
const { data: ed } = await svc.from('editions').select('id').eq('is_active', true).single();
const { data: inv } = await svc.from('invites').insert({ edition_id: ed.id, code, label: 'E2E', kind: 'normal' }).select('id').single();
const evalFile = join(tmpdir(), `lomitz-e2e-${stamp}.js`);
writeFileSync(evalFile, `
  const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  set('#name', 'E2E Test'); set('#email', ${JSON.stringify(email)});
  [...document.querySelectorAll('input[type=radio]')].find((r) => r.value === 'keins').click();
  document.querySelector('form button[type=submit]').click();
`);
let ok = false;
try {
  const out = execFileSync('node', ['tools/smoke.mjs', `${base}#/einladung/${code}`, 'Fast geschafft'],
    { env: { ...process.env, SMOKE_EVAL: evalFile, SMOKE_MOBILE: '1' }, encoding: 'utf8' });
  ok = out.includes('SMOKE OK');
  const { data: p } = await svc.from('profiles').select('id').eq('email', email).maybeSingle();
  const { data: reg } = p ? await svc.from('registrations').select('status, answers').eq('profile_id', p.id).single() : { data: null };
  console.log('Anmeldung in DB:', JSON.stringify(reg));
  ok = ok && reg?.status === 'registered';
} catch (e) {
  console.log(String(e.stdout ?? e));
} finally {
  const { data: p } = await svc.from('profiles').select('id').eq('email', email).maybeSingle();
  if (p) { await svc.from('mail_log').delete().eq('to_profile_id', p.id); await svc.auth.admin.deleteUser(p.id); }
  await svc.from('invites').delete().eq('id', inv.id);
  rmSync(evalFile, { force: true });
}
console.log(ok ? 'E2E OK' : 'E2E FAIL');
process.exit(ok ? 0 : 1);
