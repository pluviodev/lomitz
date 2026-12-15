// Handy-Check: lädt jede Seite auf 390 px (Wegwerf-Nutzer je Rolle, Testdaten über setup-pool.mjs)
// und meldet seitliches Überlaufen und zu kleine Bedienelemente. Screenshots landen im Zielordner.
// Aufruf: node --env-file=.env.test.local tools/mobile-check.mjs <basis-url> <screenshot-ordner> [nur-pfad-teil]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [base, outDir, only = ''] = process.argv.slice(2);
if (!base || !outDir) { console.error('Aufruf: tools/mobile-check.mjs <basis-url> <ordner> [filter]'); process.exit(2); }
mkdirSync(outDir, { recursive: true });

const PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')]
    .filter((el) => el.getBoundingClientRect().right > vw + 1 && !el.closest('.items, .tabs'))
    .slice(0, 6).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''));
  const small = [...document.querySelectorAll('button, a.btn, select, .input')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.height < 28; })
    .slice(0, 6).map((el) => el.tagName.toLowerCase() + ':' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 18));
  const pre = document.createElement('pre');
  pre.textContent = 'MOBILE sw=' + document.documentElement.scrollWidth + ' vw=' + vw + ' wide=[' + wide + '] small=[' + small + ']';
  document.body.prepend(pre);
})()`;
const probe = join(tmpdir(), `lomitz-probe-${Date.now()}.js`);
writeFileSync(probe, PROBE);

const pool = resolve('tools/setup-pool.mjs');
const PAGES = [
  ['anon', '/'], ['anon', '/einladung/gibtsnichtgibtsnicht'],
  ['participant', '/'], ['participant', '/spiele'], ['participant', '/spiele/neu'],
  ['participant', '/info'], ['participant', '/faq'], ['participant', '/neuigkeiten'], ['participant', '/angaben'],
  ['helper', '/orga/teilnehmer'], ['helper', '/neuigkeiten'], ['helper', '/admin/rundmail'], ['helper', '/admin/dienste'], ['helper', '/admin/ablauf'], ['helper', '/admin/faq'],
  ['admin', '/admin/zusagen'], ['admin', '/admin/einladungen'], ['admin', '/admin/rundmail'],
  ['admin', '/admin/einstellungen'], ['admin', '/admin/ablauf'], ['admin', '/admin/dienste'], ['admin', '/admin/faq'], ['admin', '/admin/rollen'],
].filter(([, p]) => p.includes(only));

let bad = 0;
for (const [role, path] of PAGES) {
  const shot = join(outDir, `${role}${path.replace(/\//g, '_') || '_'}.png`);
  const env = { ...process.env, SMOKE_MOBILE: '1', SMOKE_EVAL: probe, SMOKE_SHOT: shot };
  const args = role === 'anon'
    ? ['tools/smoke.mjs', `${base}#${path}`]
    : ['tools/shot-as.mjs', role, `${base}#${path}`, shot, pool];
  let out = '';
  try { out = execFileSync('node', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { out = String(e.stdout ?? '') + String(e.stderr ?? ''); }
  const line = out.split('\n').find((l) => l.startsWith('MOBILE')) ?? 'MOBILE ? (keine Messung)';
  const m = line.match(/sw=(\d+) vw=(\d+) wide=\[(.*?)\] small=\[(.*?)\]/);
  const ok = !!m && m[1] === m[2] && m[3] === '' && m[4] === '' && out.includes('SMOKE OK');
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'PRÜF'} ${role.padEnd(11)} ${path.padEnd(32)} ${line.replace('MOBILE ', '')}${out.includes('SMOKE OK') ? '' : ' SMOKE-FEHLER'}`);
}
console.log(bad ? `${bad} Seite(n) prüfen` : 'Alle Seiten sauber');
process.exit(bad ? 1 : 0);
