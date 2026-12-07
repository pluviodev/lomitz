// Aufruf: node tools/smoke.mjs <url> [erwarteter Text]
// Lädt die Seite headless, sammelt Konsolenfehler, prüft Text. Exit 0 = ok.
// SMOKE_SHOT=pfad.png → Screenshot; SMOKE_MOBILE=1 → Handy-Emulation (390×844).
// SMOKE_EVAL=datei.js → Skript nach dem Laden ausführen (z. B. Formular ausfüllen), danach erneut SMOKE_WAIT ms warten.
// SMOKE_PRELOAD=datei.js → Skript läuft vor der Seite (z. B. Test-Sitzung in localStorage).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, expectText = ''] = process.argv.slice(2);
if (!url) { console.error('Aufruf: node tools/smoke.mjs <url> [text]'); process.exit(2); }

const bin = [process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome'].filter(Boolean).find((p) => existsSync(p));
if (!bin) { console.error('Kein Chrome/Edge gefunden (BROWSER setzen)'); process.exit(2); }

const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'lomitz-smoke-'));
const proc = spawn(bin, ['--headless=new', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); }
  catch { /* Browser startet noch */ }
  if (!target) await sleep(200);
}
if (!target) { console.error('Browser nicht erreichbar'); proc.kill(); process.exit(2); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown')
    errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
};
const send = (method, params = {}) => new Promise((r) => {
  const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params }));
});

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
if (process.env.SMOKE_PRELOAD) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(process.env.SMOKE_PRELOAD, 'utf8') });
}
if (process.env.SMOKE_MOBILE) {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
}
await send('Page.navigate', { url });
await sleep(Number(process.env.SMOKE_WAIT ?? 4000));
if (process.env.SMOKE_EVAL) {
  await send('Runtime.evaluate', { expression: readFileSync(process.env.SMOKE_EVAL, 'utf8'), awaitPromise: true });
  await sleep(Number(process.env.SMOKE_WAIT ?? 4000));
}
const res = await send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true });
const text = res?.result?.value ?? '';
if (process.env.SMOKE_SHOT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(process.env.SMOKE_SHOT, Buffer.from(shot.data, 'base64'));
}
ws.close();
proc.kill();
try { rmSync(profile, { recursive: true, force: true }); } catch { /* Windows hält Dateien kurz fest */ }

console.log('--- Seitentext ---\n' + text.slice(0, 800));
let fail = false;
if (errors.length) { console.error('Konsolenfehler:\n' + errors.join('\n')); fail = true; }
if (expectText && !text.includes(expectText)) { console.error(`Erwarteter Text fehlt: ${expectText}`); fail = true; }
console.log(fail ? 'SMOKE FAIL' : 'SMOKE OK');
process.exit(fail ? 1 : 0);
