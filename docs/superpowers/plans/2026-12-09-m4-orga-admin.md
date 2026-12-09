# Meilenstein 4 – Orga & Admin: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **jh-Vorgabe:** keine Subagents → Ausführung **inline** mit superpowers:executing-plans.

**Goal:** Der Orga-Chef pflegt die Ausgabe komplett im Browser (Einstellungen, Bankdaten, Infotext/FAQ, Formularfragen, Mail-Texte, Ablaufplan, Rollen), die Orga verwaltet Teilnehmer (Liste, Filter, Bezahlt-Haken, CSV-Export), schreibt Neuigkeiten und verschickt Rundmails. Teilnehmer sehen Info, Ablauf, FAQ, wer dabei ist und Neuigkeiten.

**Architecture:** Fast alles läuft direkt über Supabase mit den schon bestehenden RLS-Regeln (editions/schedule_items/profiles.role = Admin, news + paid = Orga). Neu ist nur die Edge Function `broadcast` (Rundmail, einzeln verschickt, in `mail_log`). Logik ohne UI/DB als reine Core-Funktionen mit Vitest: Markdown → sicheres HTML, Ablaufplan gruppieren, Teilnehmer filtern/exportieren, Rundmail-Empfänger, Einstellungen prüfen. **Keine neue Migration nötig** (Regeln aus 0002/0004 decken M4 ab, per RLS-Tests abgesichert).

**Tech Stack:** wie M1–M3 (Svelte 5, Vite, TS ≤ 6, Supabase, Deno Edge Functions, Vitest). Keine neuen Abhängigkeiten.

**Spec:** §2 Rollen, §3 „Nach dem Login“ (Info, Teilnehmer, Neuigkeiten), „Orga-Bereich“, „Nur Admin“ (Einstellungen, Formularfragen, Ablaufplan, Rundmail, Rollen), §5 `broadcast`, Mail-Vorlagen.

## Global Constraints

- Alles aus M1–M3: Look (Wendland-Grün `#CFE84A`, Waldgrün `#17352A`, Outfit, Kanten statt Schatten), Texte Deutsch, Secrets nie im Client/Repo/Chat, Core-Module mit `.ts`-Importen und ohne DOM-/Node-APIs (werden in Deno mitgebündelt), Functions `--no-verify-jwt --use-api` + `caller()`.
- **Anlegen-Formulare stehen über der Liste** (Neuigkeit, Ablaufpunkt, Frage).
- **Markdown nur über `renderMarkdown`** (escaped erst alles, Links nur `http(s):`/`mailto:`) → `{@html}` nur mit dessen Ausgabe.
- Rundmail: einzeln pro Person, nie offene Empfängerlisten; `@example.com` wird nie verschickt (macht `sendAndLog` schon).
- Tests gegen das echte Projekt nur mit **eigener Test-Ausgabe** und `@example.com`-Accounts; niemals Rundmail an die aktive Ausgabe im Test.
- Export = CSV mit `;` und UTF-8-BOM (öffnet direkt in Excel mit Umlauten).
- Admin kann die **eigene** Rolle nicht ändern (Schutz gegen „kein Admin mehr“).
- Kein Zugriff auf echte Daten: nur bauen, testen, deployen. Echte Rundmails/Einstellungen macht die Orga.

## Dateistruktur (neu/geändert)

```
src/lib/core/markdown.ts (+test)      escapeHtml, renderMarkdown
src/lib/core/dates.ts (+test)         + formatDayLabel, daysOf
src/lib/core/schedule.ts (+test)      ScheduleItem, groupSchedule
src/lib/core/participants.ts (+test)  OrgaRow, ListFilter, filterRows, answerText, exportTable, toCsv
src/lib/core/broadcast.ts (+test)     Group, GROUPS, GROUP_LABEL, RecipientRow, recipientsFor
src/lib/core/settings.ts (+test)      EditionForm, validateEdition, normalizeIban
src/lib/core/form.ts (+test)          + parseOptions, makeQuestion
src/lib/router.ts (+test)             + info, news, orga-list, admin-broadcast, admin-settings, admin-schedule, admin-roles
src/lib/data.ts                       Edition-Typ vollständig, + loadSchedule, loadNews, profileNames
src/components/Markdown.svelte        rendert Markdown mit Typo-Styles
src/components/AdminTabs.svelte       Unternavigation Einstellungen | Ablaufplan | Rollen
src/components/Nav.svelte             Info, Neuigkeiten, Teilnehmerliste, Rundmail, Einstellungen
src/pages/Info.svelte                 Info, Ort, Ablaufplan, FAQ, „Wer ist dabei“
src/pages/News.svelte                 Neuigkeiten (Orga: Formular oben, löschen)
src/pages/OrgaList.svelte             Teilnehmerliste, Filter, Bezahlt-Haken, CSV
src/pages/AdminSettings.svelte        Ausgabe, Bank, Texte, Formularfragen, Mail-Texte
src/pages/AdminSchedule.svelte        Ablaufplan pflegen
src/pages/AdminRoles.svelte           Rollen vergeben
src/pages/AdminBroadcast.svelte       Rundmail mit Vorschau
src/App.svelte                        Routen + Rechte
supabase/functions/broadcast/index.ts
tests/rls/rls.test.ts                 + Einstellungen/Ablauf/Neuigkeiten/Rollen
tests/functions/functions.test.ts     + broadcast
package.json                          deploy:functions + broadcast
docs/STAND.md                         Stand nachziehen
```

---

### Task 1: Core – Markdown sicher rendern

**Files:**
- Create: `src/lib/core/markdown.ts`
- Test: `src/lib/core/markdown.test.ts`

**Interfaces:**
- Produces: `escapeHtml(s: string): string`, `renderMarkdown(md: string): string`

- [ ] **Step 1: Failing tests**

`src/lib/core/markdown.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { escapeHtml, renderMarkdown } from './markdown.ts';

describe('escapeHtml', () => {
  it('maskiert Sonderzeichen', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('renderMarkdown', () => {
  it('Absätze und Zeilenumbrüche', () => {
    expect(renderMarkdown('Zeile 1\nZeile 2\n\nAbsatz 2')).toBe('<p>Zeile 1<br>Zeile 2</p>\n<p>Absatz 2</p>');
  });
  it('Überschrift auch direkt vor Text', () => {
    expect(renderMarkdown('## Anfahrt\nMit dem Zug')).toBe('<h3>Anfahrt</h3><p>Mit dem Zug</p>');
  });
  it('Listen mit - oder *', () => {
    expect(renderMarkdown('- Schlafsack\n* Spiele')).toBe('<ul><li>Schlafsack</li><li>Spiele</li></ul>');
  });
  it('fett und kursiv', () => {
    expect(renderMarkdown('**wichtig** und *leise*')).toBe('<p><strong>wichtig</strong> und <em>leise</em></p>');
  });
  it('Markdown-Link und nackte URL', () => {
    expect(renderMarkdown('[Karte](https://osm.org/x) oder https://bahn.de.'))
      .toBe('<p><a href="https://osm.org/x" target="_blank" rel="noopener">Karte</a> oder <a href="https://bahn.de" target="_blank" rel="noopener">https://bahn.de</a>.</p>');
  });
  it('mailto erlaubt, javascript nicht', () => {
    expect(renderMarkdown('[Mail](mailto:orga@x.de)')).toContain('href="mailto:orga@x.de"');
    expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('<a');
  });
  it('HTML wird nie durchgelassen', () => {
    expect(renderMarkdown('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });
  it('leer → leer, Windows-Zeilenenden', () => {
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown('a\r\n\r\nb')).toBe('<p>a</p>\n<p>b</p>');
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/markdown.test.ts` → FAIL (Modul fehlt)

- [ ] **Step 3: Implementation**

`src/lib/core/markdown.ts`:
```ts
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

const link = (href: string, text: string) =>
  `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

/** Inline: Links zuerst als Platzhalter sichern, dann alles escapen, dann fett/kursiv. */
function inline(raw: string): string {
  const kept: string[] = [];
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
  let s = raw.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_m, t: string, u: string) => keep(link(u, t)));
  s = s.replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, (u) => keep(link(u, u)));
  s = escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]);
}

function block(lines: string[]): string {
  if (!lines.length) return '';
  const h = lines[0].match(/^#{1,6}\s+(.*)$/);
  if (h) return `<h3>${inline(h[1])}</h3>` + block(lines.slice(1));
  if (lines.every((l) => /^[-*]\s+/.test(l))) {
    return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  return `<p>${lines.map(inline).join('<br>')}</p>`;
}

/** Kleines, sicheres Markdown: Absätze, Überschriften (#), Listen (- / *), **fett**, *kursiv*, Links. */
export function renderMarkdown(md: string): string {
  return md.replace(/\r\n?/g, '\n').split(/\n{2,}/)
    .map((b) => b.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== ''))
    .filter((ls) => ls.length)
    .map(block)
    .join('\n');
}
```

- [ ] **Step 4: Run** `npx vitest run src/lib/core/markdown.test.ts` → PASS

- [ ] **Step 5: Commit** `git add src/lib/core/markdown.* && git commit -m "Core: sicheres Mini-Markdown"`

---

### Task 2: Core – Tage, Ablaufplan gruppieren

**Files:**
- Modify: `src/lib/core/dates.ts`, `src/lib/core/dates.test.ts`
- Create: `src/lib/core/schedule.ts`, `src/lib/core/schedule.test.ts`

**Interfaces:**
- Produces: `formatDayLabel(iso: string): string` („Donnerstag, 11. März“), `daysOf(start: string, end: string): string[]`, `interface ScheduleItem { id: string; edition_id: string; day: string; time: string; title: string; description: string; sort: number }`, `groupSchedule(items: ScheduleItem[]): { day: string; label: string; items: ScheduleItem[] }[]`

- [ ] **Step 1: Failing tests**

An `src/lib/core/dates.test.ts` anhängen (Import um `formatDayLabel, daysOf` ergänzen):
```ts
describe('formatDayLabel', () => {
  it('Wochentag + Datum', () => {
    expect(formatDayLabel('2027-03-11')).toBe('Donnerstag, 11. März');
    expect(formatDayLabel('2027-03-14')).toBe('Sonntag, 14. März');
  });
});

describe('daysOf', () => {
  it('alle Tage inklusive Ende, auch über Monatsgrenze', () => {
    expect(daysOf('2027-03-11', '2027-03-14')).toEqual(['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14']);
    expect(daysOf('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']);
  });
  it('höchstens 31 Tage', () => {
    expect(daysOf('2027-01-01', '2027-12-31')).toHaveLength(31);
  });
});
```

`src/lib/core/schedule.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { groupSchedule, type ScheduleItem } from './schedule.ts';

const it_ = (id: string, day: string, sort: number, time = ''): ScheduleItem =>
  ({ id, edition_id: 'e', day, time, title: id, description: '', sort });

describe('groupSchedule', () => {
  it('nach Tag gruppiert, innerhalb nach sort', () => {
    const g = groupSchedule([it_('c', '2027-03-12', 0), it_('b', '2027-03-11', 2), it_('a', '2027-03-11', 1)]);
    expect(g.map((d) => d.label)).toEqual(['Donnerstag, 11. März', 'Freitag, 12. März']);
    expect(g[0].items.map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('gleiche sort → nach Uhrzeit', () => {
    const g = groupSchedule([it_('spät', '2027-03-11', 0, '19:00'), it_('früh', '2027-03-11', 0, '09:00')]);
    expect(g[0].items.map((i) => i.id)).toEqual(['früh', 'spät']);
  });
  it('leer → leer', () => expect(groupSchedule([])).toEqual([]));
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/dates.test.ts src/lib/core/schedule.test.ts` → FAIL

- [ ] **Step 3: Implementation**

An `src/lib/core/dates.ts` anhängen:
```ts
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** "Donnerstag, 11. März" – rechnet in UTC, damit keine Zeitzone den Tag verschiebt. */
export function formatDayLabel(iso: string): string {
  const { d, m, y } = parts(iso);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d}. ${MONTHS[m - 1]}`;
}

/** Alle Tage von start bis end (inklusive), höchstens 31. */
export function daysOf(start: string, end: string): string[] {
  const { d, m, y } = parts(start);
  const out: string[] = [];
  for (let t = Date.UTC(y, m - 1, d); out.length < 31; t += 86_400_000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    out.push(iso);
    if (iso >= end) break;
  }
  return out;
}
```

`src/lib/core/schedule.ts`:
```ts
import { formatDayLabel } from './dates.ts';

export interface ScheduleItem {
  id: string; edition_id: string; day: string; time: string; title: string; description: string; sort: number;
}

export function groupSchedule(items: ScheduleItem[]): { day: string; label: string; items: ScheduleItem[] }[] {
  const sorted = [...items].sort((a, b) =>
    a.day.localeCompare(b.day) || a.sort - b.sort || a.time.localeCompare(b.time));
  const out: { day: string; label: string; items: ScheduleItem[] }[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last?.day === i.day) last.items.push(i);
    else out.push({ day: i.day, label: formatDayLabel(i.day), items: [i] });
  }
  return out;
}
```

- [ ] **Step 4: Run** dieselben Tests → PASS

- [ ] **Step 5: Commit** `git add src/lib/core/dates.* src/lib/core/schedule.* && git commit -m "Core: Tageslabels und Ablaufplan-Gruppierung"`

---

### Task 3: Core – Teilnehmerliste filtern und exportieren

**Files:**
- Create: `src/lib/core/participants.ts`, `src/lib/core/participants.test.ts`

**Interfaces:**
- Consumes: `Question`, `Answers` (form.ts), `amountFor` (money.ts), `STATUS_ADMIN`, `RegCore`, `EditionCore`, `PriceCategory`
- Produces:
  - `interface OrgaRow extends RegCore { profile_id: string; price_category: PriceCategory; amount: number | null; paid: boolean; paid_at: string | null; answers: Answers; profiles: { name: string; email: string } }`
  - `interface ListFilter { status: 'active' | 'all' | RegStatus; paid: 'all' | 'yes' | 'no'; cooking: boolean; children: boolean }`
  - `filterRows(rows: OrgaRow[], f: ListFilter): OrgaRow[]` (nach Name sortiert)
  - `answerText(q: Question, v: string | boolean | undefined): string`
  - `rowAmount(r: OrgaRow, e: Pick<EditionCore,'price_regular'|'price_reduced'>): number`
  - `exportTable(rows: OrgaRow[], qs: Question[], e): string[][]`
  - `toCsv(table: string[][]): string`

- [ ] **Step 1: Failing tests**

`src/lib/core/participants.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { answerText, exportTable, filterRows, toCsv, type ListFilter, type OrgaRow } from './participants.ts';
import { buildQuestions } from './form.ts';

const row = (name: string, o: Partial<OrgaRow> = {}): OrgaRow => ({
  id: name, profile_id: `p-${name}`, status: 'confirmed', is_orga: false, is_returning: false,
  registered_at: '2027-01-01T10:00:00Z', price_category: 'regular', amount: null, paid: false, paid_at: null,
  answers: {}, profiles: { name, email: `${name.toLowerCase()}@x.de` }, ...o,
});
const all: ListFilter = { status: 'all', paid: 'all', cooking: false, children: false };
const e = { price_regular: 80, price_reduced: 60 };

describe('filterRows', () => {
  const rows = [
    row('Tobi', { paid: true, answers: { cooking: true } }),
    row('Anna', { status: 'cancelled' }),
    row('Mara', { status: 'waitlist', answers: { children: '2' } }),
    row('Kai', { answers: { children: 'keins' } }),
  ];
  it('alle, nach Name sortiert', () => {
    expect(filterRows(rows, all).map((r) => r.id)).toEqual(['Anna', 'Kai', 'Mara', 'Tobi']);
  });
  it('active = ohne Abgesagte', () => {
    expect(filterRows(rows, { ...all, status: 'active' }).map((r) => r.id)).toEqual(['Kai', 'Mara', 'Tobi']);
  });
  it('Status, bezahlt, Kochhilfe, Kinder', () => {
    expect(filterRows(rows, { ...all, status: 'waitlist' }).map((r) => r.id)).toEqual(['Mara']);
    expect(filterRows(rows, { ...all, paid: 'yes' }).map((r) => r.id)).toEqual(['Tobi']);
    expect(filterRows(rows, { ...all, paid: 'no' }).map((r) => r.id)).toEqual(['Anna', 'Kai', 'Mara']);
    expect(filterRows(rows, { ...all, cooking: true }).map((r) => r.id)).toEqual(['Tobi']);
    expect(filterRows(rows, { ...all, children: true }).map((r) => r.id)).toEqual(['Mara']);
  });
});

describe('answerText', () => {
  const [cooking, children] = buildQuestions(
    { fixed: { cooking: true, children: true, reduced: false, notes: false }, custom: [] },
    { price_reduced: null, reduced_label: '' });
  it('ja/nein, Text, leer', () => {
    expect(answerText(cooking, true)).toBe('ja');
    expect(answerText(cooking, false)).toBe('nein');
    expect(answerText(cooking, undefined)).toBe('nein');
    expect(answerText(children, '2')).toBe('2');
    expect(answerText(children, undefined)).toBe('');
  });
});

describe('exportTable', () => {
  it('Kopfzeile + Zeilen mit Antworten', () => {
    const qs = buildQuestions({ fixed: { cooking: true, children: true, reduced: false, notes: true }, custom: [] },
      { price_reduced: null, reduced_label: '' });
    const t = exportTable([
      row('Mara', { is_returning: true, paid: true, answers: { cooking: true, children: '1', notes: 'vegan' } }),
      row('Lu', { is_orga: true, price_category: 'reduced', amount: 62.5 }),
    ], qs, e);
    expect(t[0]).toEqual(['Name', 'Mail', 'Status', 'Gruppe', 'Betrag', 'Bezahlt',
      'Ich helfe beim Kochen mit', 'Kinder, die mitkommen', 'Anmerkungen (z. B. Unverträglichkeiten)']);
    expect(t[1]).toEqual(['Mara', 'mara@x.de', 'Dabei', 'Stammgast', '80', 'ja', 'ja', '1', 'vegan']);
    expect(t[2]).toEqual(['Lu', 'lu@x.de', 'Dabei', 'Orga', '62,5', 'nein', 'nein', '', '']);
  });
});

describe('toCsv', () => {
  it('Semikolon, Quoting, BOM, CRLF', () => {
    expect(toCsv([['a', 'b;c'], ['x"y', 'z\nw']])).toBe('﻿a;"b;c"\r\n"x""y";"z\nw"');
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/participants.test.ts` → FAIL

- [ ] **Step 3: Implementation**

`src/lib/core/participants.ts`:
```ts
import type { Answers, Question } from './form.ts';
import type { EditionCore, PriceCategory, RegCore, RegStatus } from './types.ts';
import { STATUS_ADMIN } from './types.ts';
import { amountFor } from './money.ts';

export interface OrgaRow extends RegCore {
  profile_id: string;
  price_category: PriceCategory;
  amount: number | null;
  paid: boolean;
  paid_at: string | null;
  answers: Answers;
  profiles: { name: string; email: string };
}

export interface ListFilter {
  status: 'active' | 'all' | RegStatus;
  paid: 'all' | 'yes' | 'no';
  cooking: boolean;
  children: boolean;
}

export function filterRows(rows: OrgaRow[], f: ListFilter): OrgaRow[] {
  return rows
    .filter((r) => f.status === 'all' || (f.status === 'active' ? r.status !== 'cancelled' : r.status === f.status))
    .filter((r) => f.paid === 'all' || r.paid === (f.paid === 'yes'))
    .filter((r) => !f.cooking || r.answers.cooking === true)
    .filter((r) => !f.children || (typeof r.answers.children === 'string' && r.answers.children !== 'keins'))
    .sort((a, b) => a.profiles.name.localeCompare(b.profiles.name, 'de'));
}

export function answerText(q: Question, v: string | boolean | undefined): string {
  if (q.type === 'bool') return v === true ? 'ja' : 'nein';
  return typeof v === 'string' ? v : '';
}

export function rowAmount(r: OrgaRow, e: Pick<EditionCore, 'price_regular' | 'price_reduced'>): number {
  return Number(r.amount ?? amountFor(r.price_category, e));
}

const group = (r: OrgaRow) => (r.is_orga ? 'Orga' : r.is_returning ? 'Stammgast' : '');

export function exportTable(
  rows: OrgaRow[], qs: Question[], e: Pick<EditionCore, 'price_regular' | 'price_reduced'>,
): string[][] {
  return [
    ['Name', 'Mail', 'Status', 'Gruppe', 'Betrag', 'Bezahlt', ...qs.map((q) => q.label)],
    ...rows.map((r) => [
      r.profiles.name, r.profiles.email, STATUS_ADMIN[r.status], group(r),
      String(rowAmount(r, e)).replace('.', ','), r.paid ? 'ja' : 'nein',
      ...qs.map((q) => answerText(q, r.answers[q.key])),
    ]),
  ];
}

const cell = (s: string) => (/[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV für Excel: Semikolon, CRLF, UTF-8-BOM. */
export function toCsv(table: string[][]): string {
  return '﻿' + table.map((r) => r.map(cell).join(';')).join('\r\n');
}
```

- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `git add src/lib/core/participants.* && git commit -m "Core: Teilnehmerliste filtern, CSV-Export"`

---

### Task 4: Core – Rundmail-Empfänger

**Files:**
- Create: `src/lib/core/broadcast.ts`, `src/lib/core/broadcast.test.ts`

**Interfaces:**
- Produces: `type Group = 'all' | 'confirmed' | 'waitlist' | 'unpaid' | 'cooking' | 'orga'`, `GROUPS: Group[]`, `GROUP_LABEL: Record<Group, string>`, `interface RecipientRow { profile_id: string; status: RegStatus; paid: boolean; is_orga: boolean; answers: Answers; amount: number | null; profiles: { name: string; email: string; role: 'participant' | 'helper' | 'admin' } }`, `recipientsFor(group: Group, rows: RecipientRow[]): RecipientRow[]`

Alle Gruppen beziehen sich auf **nicht abgesagte Anmeldungen der Ausgabe** (auch „Orga“ = Anmeldung mit Orga-Link oder Rolle Helfer/Admin) → im Test nur Test-Ausgabe betroffen.

- [ ] **Step 1: Failing tests**

`src/lib/core/broadcast.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { GROUPS, recipientsFor, type RecipientRow } from './broadcast.ts';

const r = (id: string, o: Partial<RecipientRow> = {}): RecipientRow => ({
  profile_id: id, status: 'confirmed', paid: false, is_orga: false, answers: {}, amount: null,
  profiles: { name: id, email: `${id}@x.de`, role: 'participant' }, ...o,
});
const rows = [
  r('dabei-bezahlt', { paid: true }),
  r('dabei-offen', { answers: { cooking: true } }),
  r('warte', { status: 'waitlist' }),
  r('neu', { status: 'registered' }),
  r('weg', { status: 'cancelled', answers: { cooking: true } }),
  r('lukas', { is_orga: true, paid: true }),
  r('helferin', { status: 'registered', profiles: { name: 'h', email: 'h@x.de', role: 'helper' } }),
];
const ids = (g: Parameters<typeof recipientsFor>[0]) => recipientsFor(g, rows).map((x) => x.profile_id);

describe('recipientsFor', () => {
  it('Abgesagte bekommen nie etwas', () => {
    for (const g of GROUPS) expect(ids(g)).not.toContain('weg');
  });
  it('alle Angemeldeten', () => {
    expect(ids('all')).toEqual(['dabei-bezahlt', 'dabei-offen', 'warte', 'neu', 'lukas', 'helferin']);
  });
  it('dabei / Warteliste / unbezahlt', () => {
    expect(ids('confirmed')).toEqual(['dabei-bezahlt', 'dabei-offen', 'lukas']);
    expect(ids('waitlist')).toEqual(['warte']);
    expect(ids('unpaid')).toEqual(['dabei-offen']);
  });
  it('Kochhelfer und Orga', () => {
    expect(ids('cooking')).toEqual(['dabei-offen']);
    expect(ids('orga')).toEqual(['lukas', 'helferin']);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/broadcast.test.ts` → FAIL

- [ ] **Step 3: Implementation**

`src/lib/core/broadcast.ts`:
```ts
import type { Answers } from './form.ts';
import type { RegStatus } from './types.ts';

export type Group = 'all' | 'confirmed' | 'waitlist' | 'unpaid' | 'cooking' | 'orga';
export const GROUPS: Group[] = ['all', 'confirmed', 'waitlist', 'unpaid', 'cooking', 'orga'];
export const GROUP_LABEL: Record<Group, string> = {
  all: 'Alle Angemeldeten',
  confirmed: 'Alle, die dabei sind',
  waitlist: 'Warteliste',
  unpaid: 'Dabei, aber noch nicht bezahlt',
  cooking: 'Kochhelfer',
  orga: 'Orga',
};

export interface RecipientRow {
  profile_id: string;
  status: RegStatus;
  paid: boolean;
  is_orga: boolean;
  answers: Answers;
  amount: number | null;
  profiles: { name: string; email: string; role: 'participant' | 'helper' | 'admin' };
}

const TEST: Record<Group, (r: RecipientRow) => boolean> = {
  all: () => true,
  confirmed: (r) => r.status === 'confirmed',
  waitlist: (r) => r.status === 'waitlist',
  unpaid: (r) => r.status === 'confirmed' && !r.paid,
  cooking: (r) => r.answers.cooking === true,
  orga: (r) => r.is_orga || r.profiles.role !== 'participant',
};

export function recipientsFor(group: Group, rows: RecipientRow[]): RecipientRow[] {
  return rows.filter((r) => r.status !== 'cancelled' && TEST[group](r));
}
```

- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `git add src/lib/core/broadcast.* && git commit -m "Core: Rundmail-Empfängergruppen"`

---

### Task 5: Core – Einstellungen prüfen, Fragen bauen

**Files:**
- Create: `src/lib/core/settings.ts`, `src/lib/core/settings.test.ts`
- Modify: `src/lib/core/form.ts`, `src/lib/core/form.test.ts`

**Interfaces:**
- Produces:
  - `interface EditionForm { title: string; starts_on: string; ends_on: string; location: string; address: string; capacity: number; price_regular: number; price_reduced: number | null; reduced_label: string; returning_deadline: string | null; cancel_fee_after: string | null; bank_recipient: string; bank_iban: string; payment_reference_pattern: string; reminder_days_before: number; info_md: string; faq_md: string }`
  - `validateEdition(f: EditionForm): Record<string, string>` (Feldname → Fehlertext, leer = ok)
  - `normalizeIban(s: string): string` („DE12 3456 …“)
  - `parseOptions(text: string): string[]`
  - `makeQuestion(id: string, label: string, type: QuestionType, optionsText: string, required: boolean): { question?: CustomQuestion; error?: string }`

- [ ] **Step 1: Failing tests**

`src/lib/core/settings.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { normalizeIban, validateEdition, type EditionForm } from './settings.ts';

const ok: EditionForm = {
  title: 'Lomitz 2027', starts_on: '2027-03-11', ends_on: '2027-03-14', location: 'LOMIZIL', address: '',
  capacity: 35, price_regular: 80, price_reduced: null, reduced_label: '', returning_deadline: '2027-01-31',
  cancel_fee_after: '2027-03-01', bank_recipient: '', bank_iban: '', payment_reference_pattern: 'Lomitz {jahr} {name}',
  reminder_days_before: 7, info_md: '', faq_md: '',
};

describe('validateEdition', () => {
  it('gültig → keine Fehler', () => expect(validateEdition(ok)).toEqual({}));
  it('Pflichtfelder und Zeitraum', () => {
    const e = validateEdition({ ...ok, title: ' ', ends_on: '2027-03-10' });
    expect(Object.keys(e).sort()).toEqual(['ends_on', 'title']);
  });
  it('Zahlen', () => {
    const e = validateEdition({ ...ok, capacity: -1, price_regular: NaN, reminder_days_before: 1.5 });
    expect(Object.keys(e).sort()).toEqual(['capacity', 'price_regular', 'reminder_days_before']);
  });
  it('Ermäßigung braucht Bezeichnung', () => {
    expect(validateEdition({ ...ok, price_reduced: 60 })).toHaveProperty('reduced_label');
    expect(validateEdition({ ...ok, price_reduced: 60, reduced_label: 'Studierende' })).toEqual({});
  });
  it('IBAN grob prüfen, leer erlaubt', () => {
    expect(validateEdition({ ...ok, bank_iban: 'DE89 3704 0044 0532 0130 00' })).toEqual({});
    expect(validateEdition({ ...ok, bank_iban: 'quatsch' })).toHaveProperty('bank_iban');
  });
});

describe('normalizeIban', () => {
  it('Großbuchstaben, Vierergruppen', () => {
    expect(normalizeIban(' de89370400440532013000 ')).toBe('DE89 3704 0044 0532 0130 00');
    expect(normalizeIban('')).toBe('');
  });
});
```

An `src/lib/core/form.test.ts` anhängen (Import um `makeQuestion, parseOptions` ergänzen):
```ts
describe('parseOptions / makeQuestion', () => {
  it('Optionen aus Komma oder Zeilen, ohne Leere/Doppelte', () => {
    expect(parseOptions('Zug, Auto\nRad,, Zug')).toEqual(['Zug', 'Auto', 'Rad']);
  });
  it('Text- und Ja/Nein-Frage', () => {
    expect(makeQuestion('a1', ' Lieblingsspiel? ', 'text', '', true))
      .toEqual({ question: { id: 'a1', label: 'Lieblingsspiel?', type: 'text', required: true } });
    expect(makeQuestion('a2', 'Bahn?', 'bool', 'egal', false).question)
      .toEqual({ id: 'a2', label: 'Bahn?', type: 'bool', required: false });
  });
  it('Auswahl braucht mind. 2 Optionen', () => {
    expect(makeQuestion('a3', 'Anreise', 'choice', 'Zug', false).error).toBe('Mindestens zwei Optionen angeben');
    expect(makeQuestion('a3', 'Anreise', 'choice', 'Zug, Auto', false).question?.options).toEqual(['Zug', 'Auto']);
  });
  it('Frage braucht Text', () => {
    expect(makeQuestion('a4', '  ', 'text', '', false).error).toBe('Bitte eine Frage eintragen');
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/settings.test.ts src/lib/core/form.test.ts` → FAIL

- [ ] **Step 3: Implementation**

`src/lib/core/settings.ts`:
```ts
export interface EditionForm {
  title: string; starts_on: string; ends_on: string; location: string; address: string;
  capacity: number; price_regular: number; price_reduced: number | null; reduced_label: string;
  returning_deadline: string | null; cancel_fee_after: string | null;
  bank_recipient: string; bank_iban: string; payment_reference_pattern: string;
  reminder_days_before: number; info_md: string; faq_md: string;
}

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const nonNegInt = (n: number) => Number.isInteger(n) && n >= 0;
const nonNeg = (n: number) => Number.isFinite(n) && n >= 0;

export function normalizeIban(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

export function validateEdition(f: EditionForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = 'Bitte einen Titel eintragen';
  if (!isDate(f.starts_on)) e.starts_on = 'Bitte Startdatum wählen';
  if (!isDate(f.ends_on)) e.ends_on = 'Bitte Enddatum wählen';
  else if (isDate(f.starts_on) && f.ends_on < f.starts_on) e.ends_on = 'Ende liegt vor dem Start';
  if (!nonNegInt(f.capacity)) e.capacity = 'Ganze Zahl ab 0';
  if (!nonNeg(f.price_regular)) e.price_regular = 'Betrag ab 0';
  if (f.price_reduced !== null) {
    if (!nonNeg(f.price_reduced)) e.price_reduced = 'Betrag ab 0';
    if (!f.reduced_label.trim()) e.reduced_label = 'Für wen gilt die Ermäßigung?';
  }
  if (!nonNegInt(f.reminder_days_before)) e.reminder_days_before = 'Ganze Zahl ab 0';
  const iban = f.bank_iban.replace(/\s+/g, '').toUpperCase();
  if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) e.bank_iban = 'Das sieht nicht nach einer IBAN aus';
  return e;
}
```

An `src/lib/core/form.ts` anhängen (Import oben um `QuestionType` ergänzen: `import type { CustomQuestion, EditionCore, FormConfig, PriceCategory, QuestionType } from './types.ts';`):
```ts
export function parseOptions(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
}

export function makeQuestion(
  id: string, label: string, type: QuestionType, optionsText: string, required: boolean,
): { question?: CustomQuestion; error?: string } {
  const l = label.trim();
  if (!l) return { error: 'Bitte eine Frage eintragen' };
  if (type !== 'choice') return { question: { id, label: l, type, required } };
  const options = parseOptions(optionsText);
  if (options.length < 2) return { error: 'Mindestens zwei Optionen angeben' };
  return { question: { id, label: l, type, options, required } };
}
```

- [ ] **Step 4: Run** → PASS, dann `npm test` (alle Core-Tests grün)
- [ ] **Step 5: Commit** `git add src/lib/core && git commit -m "Core: Einstellungen prüfen, eigene Fragen bauen"`

---

### Task 6: Router, Daten-Helfer, Navigation, Bausteine

**Files:**
- Modify: `src/lib/router.ts`, `src/lib/router.test.ts`, `src/lib/data.ts`, `src/components/Nav.svelte`, `src/App.svelte`
- Create: `src/components/Markdown.svelte`, `src/components/AdminTabs.svelte`

**Interfaces:**
- Produces: Routen `info` (`/info`), `news` (`/neuigkeiten`), `orga-list` (`/orga/teilnehmer`), `admin-broadcast` (`/admin/rundmail`), `admin-settings` (`/admin/einstellungen`), `admin-schedule` (`/admin/ablauf`), `admin-roles` (`/admin/rollen`); `Edition` mit allen Spalten; `loadSchedule(editionId): Promise<ScheduleItem[]>`, `type News = { id; edition_id; title; body_md; author_id: string | null; created_at }`, `loadNews(editionId): Promise<News[]>`, `profileNames(ids: string[]): Promise<Record<string, string>>`; `<Markdown md={string} />`; `<AdminTabs active="settings" | "schedule" | "roles" />`

- [ ] **Step 1: Failing test** – an `src/lib/router.test.ts` anhängen:
```ts
describe('M4-Routen', () => {
  it('Info, Neuigkeiten, Orga, Admin', () => {
    expect(parseRoute('#/info')).toEqual({ name: 'info' });
    expect(parseRoute('#/neuigkeiten')).toEqual({ name: 'news' });
    expect(parseRoute('#/orga/teilnehmer')).toEqual({ name: 'orga-list' });
    expect(parseRoute('#/admin/rundmail')).toEqual({ name: 'admin-broadcast' });
    expect(parseRoute('#/admin/einstellungen')).toEqual({ name: 'admin-settings' });
    expect(parseRoute('#/admin/ablauf')).toEqual({ name: 'admin-schedule' });
    expect(parseRoute('#/admin/rollen')).toEqual({ name: 'admin-roles' });
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/router.test.ts` → FAIL

- [ ] **Step 3: Router** – in `src/lib/router.ts` den `Route`-Typ um diese Varianten erweitern (vor `notfound`):
```ts
  | { name: 'info' }
  | { name: 'news' }
  | { name: 'orga-list' }
  | { name: 'admin-broadcast' }
  | { name: 'admin-settings' }
  | { name: 'admin-schedule' }
  | { name: 'admin-roles' }
```
und in `FIXED` ergänzen:
```ts
  '/info': { name: 'info' },
  '/neuigkeiten': { name: 'news' },
  '/orga/teilnehmer': { name: 'orga-list' },
  '/admin/rundmail': { name: 'admin-broadcast' },
  '/admin/einstellungen': { name: 'admin-settings' },
  '/admin/ablauf': { name: 'admin-schedule' },
  '/admin/rollen': { name: 'admin-roles' },
```
Run → PASS.

- [ ] **Step 4: Daten-Helfer** – in `src/lib/data.ts`:

`Edition`-Typ ersetzen durch:
```ts
export type Edition = EditionCore & {
  id: string; is_active: boolean; address: string; info_md: string; faq_md: string; reminder_days_before: number;
};
export type News = { id: string; edition_id: string; title: string; body_md: string; author_id: string | null; created_at: string };
```
Import ergänzen: `import type { ScheduleItem } from './core/schedule.ts';` und anhängen:
```ts
export async function loadSchedule(editionId: string): Promise<ScheduleItem[]> {
  const { data, error } = await supabase.from('schedule_items').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as ScheduleItem[];
}

export async function loadNews(editionId: string): Promise<News[]> {
  const { data, error } = await supabase.from('news').select('*').eq('edition_id', editionId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as News[];
}

export async function profileNames(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return {};
  const { data } = await supabase.from('profile_names').select('id, name').in('id', uniq);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.name]));
}
```

- [ ] **Step 5: Bausteine**

`src/components/Markdown.svelte`:
```svelte
<script lang="ts">
  import { renderMarkdown } from '../lib/core/markdown.ts';
  let { md }: { md: string } = $props();
</script>

<div class="md">{@html renderMarkdown(md)}</div>

<style>
  .md { max-width: 680px; font-size: 16px; }
  .md :global(h3) { font-weight: 900; text-transform: uppercase; font-size: 17px; margin: 22px 0 6px; }
  .md :global(p) { margin: 0 0 12px; }
  .md :global(ul) { margin: 0 0 12px; padding-left: 20px; }
  .md :global(a) { font-weight: 700; }
</style>
```

`src/components/AdminTabs.svelte`:
```svelte
<script lang="ts">
  let { active }: { active: 'settings' | 'schedule' | 'roles' } = $props();
  const tabs = [
    { id: 'settings', href: '#/admin/einstellungen', label: 'Einstellungen' },
    { id: 'schedule', href: '#/admin/ablauf', label: 'Ablaufplan' },
    { id: 'roles', href: '#/admin/rollen', label: 'Rollen' },
  ] as const;
</script>

<div class="tabs">
  {#each tabs as t}<a class:on={active === t.id} href={t.href}>{t.label}</a>{/each}
</div>

<style>
  .tabs { display: flex; gap: 0; margin: -6px 0 22px; border-bottom: 2.5px solid var(--ink); overflow-x: auto; }
  a { padding: 8px 14px; font-weight: 800; font-size: 13px; text-transform: uppercase; text-decoration: none; white-space: nowrap; }
  .on { background: var(--ink); color: #fff; }
</style>
```

- [ ] **Step 6: Navigation** – in `src/components/Nav.svelte` das `items`-Array ersetzen:
```ts
  const role = $derived(auth.profile?.role ?? 'participant');
  const items = $derived([
    { id: 'home', href: '#/', label: 'Mein Lomitz' },
    { id: 'games', href: '#/spiele', label: 'Spiele' },
    { id: 'info', href: '#/info', label: 'Info' },
    { id: 'news', href: '#/neuigkeiten', label: 'Neuigkeiten' },
    { id: 'details', href: '#/angaben', label: 'Meine Angaben' },
    ...(role !== 'participant' ? [{ id: 'orga-list', href: '#/orga/teilnehmer', label: 'Teilnehmerliste' }] : []),
    ...(role === 'admin'
      ? [
          { id: 'admin-admission', href: '#/admin/zusagen', label: 'Zusagen' },
          { id: 'admin-invites', href: '#/admin/einladungen', label: 'Einladungen' },
          { id: 'admin-broadcast', href: '#/admin/rundmail', label: 'Rundmail' },
          { id: 'admin-settings', href: '#/admin/einstellungen', label: 'Einstellungen' },
        ]
      : []),
  ]);
```
Admin-Unterseiten Ablauf/Rollen übergeben `active="admin-settings"` an `<Nav>`.

- [ ] **Step 7: Prüfen** – App-Zweige kommen je Seite in Task 7–12 dazu. Hier nur:

Run: `npm run check && npm test` → 0 Fehler, alle Tests grün.

- [ ] **Step 8: Commit** `git add src && git commit -m "Router, Datenhelfer, Navigation und Bausteine für Orga/Admin"`

---

### Task 7: Info-Seite (Info, Ort, Ablauf, FAQ, Wer ist dabei)

**Files:**
- Create: `src/pages/Info.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `activeEdition`, `loadSchedule`, `groupSchedule`, `formatDateRange`, `<Markdown>`, Sicht `participants_public (edition_id, name)`

- [ ] **Step 1: Seite**

`src/pages/Info.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import Markdown from '../components/Markdown.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadSchedule, type Edition } from '../lib/data';
  import { groupSchedule, type ScheduleItem } from '../lib/core/schedule.ts';
  import { formatDateRange } from '../lib/core/dates.ts';

  let edition = $state<Edition | null>(null);
  let items = $state<ScheduleItem[]>([]);
  let names = $state<string[]>([]);
  let unreachable = $state(false);

  onMount(async () => {
    try {
      edition = await activeEdition();
      items = await loadSchedule(edition.id);
      const { data } = await supabase.from('participants_public').select('name').eq('edition_id', edition.id);
      names = (data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'de'));
    } catch {
      unreachable = true;
    }
  });

  const days = $derived(groupSchedule(items));
</script>

<Nav active="info" />
{#if unreachable}
  <Unreachable />
{:else if edition}
  <main class="page">
    <h1 class="h-display">Info</h1>
    <div class="facts">
      <div class="row"><span>Wann</span><b>{formatDateRange(edition.starts_on, edition.ends_on)}</b></div>
      <div class="row"><span>Wo</span><b>{edition.location}{edition.address ? `, ${edition.address}` : ''}</b></div>
    </div>
    {#if edition.info_md.trim()}<Markdown md={edition.info_md} />{/if}

    <h2>Ablaufplan</h2>
    {#each days as d (d.day)}
      <h3 class="day">{d.label}</h3>
      {#each d.items as i (i.id)}
        <div class="slot">
          <span class="time">{i.time}</span>
          <div><b>{i.title}</b>{#if i.description.trim()}<Markdown md={i.description} />{/if}</div>
        </div>
      {/each}
    {:else}
      <p class="muted">Der Ablaufplan kommt noch.</p>
    {/each}

    {#if edition.faq_md.trim()}
      <h2>FAQ</h2>
      <Markdown md={edition.faq_md} />
    {/if}

    <h2>Wer ist dabei ({names.length})</h2>
    {#if names.length}
      <p class="names">{names.join(' · ')}</p>
    {:else}
      <p class="muted">Noch niemand zugesagt.</p>
    {/if}
  </main>
{/if}

<style>
  .facts { max-width: 560px; margin-bottom: 20px; }
  .day { font-weight: 900; font-size: 15px; text-transform: uppercase; margin: 20px 0 4px; background: var(--lime); display: inline-block; padding: 2px 8px; }
  .slot { display: grid; grid-template-columns: 64px 1fr; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .time { font-weight: 800; }
  .slot :global(.md) { font-size: 14px; margin-top: 2px; }
  .names { font-weight: 600; max-width: 680px; }
  .muted { opacity: .7; }
</style>
```

- [ ] **Step 2: App** – in `src/App.svelte` importieren `import Info from './pages/Info.svelte';` und vor dem `details`-Zweig ergänzen:
```svelte
{:else if route.name === 'info'}
  <Info />
```

- [ ] **Step 3: Prüfen** `npm run check` → 0 Fehler. Lokal: `npm run dev`, als Teilnehmer per `tools/shot-as.mjs participant "http://localhost:5173/lomitz/#/info" info.png` → Seite zeigt Termin, „Der Ablaufplan kommt noch.“, „Wer ist dabei (0)“ (bzw. vorhandene Testdaten), keine Konsolenfehler.

- [ ] **Step 4: Commit** `git add src && git commit -m "Info-Seite mit Ablaufplan, FAQ und Teilnehmernamen"`

---

### Task 8: Neuigkeiten (lesen; Orga schreibt/löscht)

**Files:**
- Create: `src/pages/News.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `loadNews`, `profileNames`, `News`, `<Markdown>`, `formatDateTime`, `auth.profile.role`

- [ ] **Step 1: Seite**

`src/pages/News.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import Markdown from '../components/Markdown.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadNews, profileNames, type Edition, type News } from '../lib/data';
  import { formatDateTime } from '../lib/core/dates.ts';

  let edition = $state<Edition | null>(null);
  let news = $state<News[]>([]);
  let authors = $state<Record<string, string>>({});
  let title = $state('');
  let body = $state('');
  let saving = $state(false);
  let failed = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);
  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    news = await loadNews(edition!.id);
    authors = await profileNames(news.map((n) => n.author_id).filter((x): x is string => !!x));
  }

  async function post(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    if (!title.trim()) { failed = 'Bitte einen Titel eintragen.'; return; }
    saving = true;
    const { error } = await supabase.from('news').insert({
      edition_id: edition!.id, title: title.trim(), body_md: body.trim(), author_id: auth.profile!.id,
    });
    saving = false;
    if (error) { failed = 'Speichern hat nicht geklappt.'; return; }
    title = '';
    body = '';
    await load();
  }

  async function remove(id: string) {
    await supabase.from('news').delete().eq('id', id);
    confirmDel = null;
    await load();
  }
</script>

<Nav active="news" />
<main class="page">
  <h1 class="h-display">Neuigkeiten</h1>

  {#if isOrga}
    <form class="new" onsubmit={post} novalidate>
      <label class="label" for="nt">Neue Neuigkeit</label>
      <input id="nt" class="input" placeholder="Titel" bind:value={title} />
      <textarea class="input" rows="5" placeholder="Text (Markdown: **fett**, - Liste, [Link](https://…))" bind:value={body}></textarea>
      <button class="btn" type="submit" disabled={saving}>{saving ? 'Speichert …' : 'Veröffentlichen'}</button>
      {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    </form>
  {/if}

  {#each news as n (n.id)}
    <article>
      <div class="meta">{formatDateTime(n.created_at)}{n.author_id && authors[n.author_id] ? ` · ${authors[n.author_id]}` : ''}</div>
      <h2>{n.title}</h2>
      {#if n.body_md}<Markdown md={n.body_md} />{/if}
      {#if isOrga}
        {#if confirmDel === n.id}
          <span class="really">Wirklich löschen?
            <button class="lnk" onclick={() => remove(n.id)}>Ja</button>
            <button class="lnk" onclick={() => (confirmDel = null)}>Nein</button></span>
        {:else}
          <button class="lnk" onclick={() => (confirmDel = n.id)}>löschen</button>
        {/if}
      {/if}
    </article>
  {:else}
    <p class="muted">Noch keine Neuigkeiten.</p>
  {/each}
</main>

<style>
  .new { display: grid; gap: 10px; max-width: 680px; margin-bottom: 28px; padding: 14px; border: 2.5px solid var(--ink); }
  .new .btn { width: auto; justify-self: start; padding: 11px 18px; }
  article { border-top: 2.5px solid var(--ink); padding: 14px 0; max-width: 680px; }
  article h2 { margin: 4px 0 8px; }
  .meta { font-size: 13px; opacity: .7; font-weight: 600; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; }
  .really { font-size: 14px; font-weight: 600; }
  .muted { opacity: .7; }
</style>
```

- [ ] **Step 2: App** – Import `import News from './pages/News.svelte';`, Zweig:
```svelte
{:else if route.name === 'news'}
  <News />
```

- [ ] **Step 3: Prüfen** `npm run check`; Screenshot als `helper` (Formular sichtbar) und als `participant` (kein Formular).
- [ ] **Step 4: Commit** `git add src && git commit -m "Neuigkeiten: lesen, Orga schreibt und löscht"`

---

### Task 9: Teilnehmerliste (Orga) mit Filtern, Bezahlt-Haken, CSV

**Files:**
- Create: `src/pages/OrgaList.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `filterRows`, `exportTable`, `toCsv`, `answerText`, `rowAmount`, `OrgaRow`, `ListFilter`, `buildQuestions`, `formatEuro`, `STATUS_ADMIN`

- [ ] **Step 1: Seite**

`src/pages/OrgaList.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, type Edition } from '../lib/data';
  import { buildQuestions } from '../lib/core/form.ts';
  import { answerText, exportTable, filterRows, rowAmount, toCsv, type ListFilter, type OrgaRow } from '../lib/core/participants.ts';
  import { formatEuro } from '../lib/core/money.ts';
  import { STATUS_ADMIN } from '../lib/core/types.ts';

  let edition = $state<Edition | null>(null);
  let rows = $state<OrgaRow[]>([]);
  let f = $state<ListFilter>({ status: 'active', paid: 'all', cooking: false, children: false });
  let open = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    const { data } = await supabase.from('registrations').select('*, profiles(name, email)').eq('edition_id', edition.id);
    rows = (data ?? []) as OrgaRow[];
  });

  const qs = $derived(edition ? buildQuestions(edition.form_config, edition) : []);
  const shown = $derived(filterRows(rows, f));
  const paidCount = $derived(shown.filter((r) => r.paid).length);

  async function togglePaid(r: OrgaRow) {
    const paid = !r.paid;
    const { error } = await supabase.from('registrations')
      .update({ paid, paid_at: paid ? new Date().toISOString() : null }).eq('id', r.id);
    if (!error) rows = rows.map((x) => (x.id === r.id ? { ...x, paid, paid_at: paid ? new Date().toISOString() : null } : x));
  }

  function download() {
    const blob = new Blob([toCsv(exportTable(shown, qs, edition!))], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lomitz-${edition!.slug}-teilnehmer.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
</script>

<Nav active="orga-list" />
<main class="page">
  <h1 class="h-display">Teilnehmer</h1>
  <div class="filters">
    <select class="input" bind:value={f.status} aria-label="Status">
      <option value="active">Alle ohne Absagen</option>
      <option value="all">Alle</option>
      <option value="confirmed">Dabei</option>
      <option value="waitlist">Warteliste</option>
      <option value="registered">Angemeldet (offen)</option>
      <option value="cancelled">Abgesagt</option>
    </select>
    <select class="input" bind:value={f.paid} aria-label="Bezahlt">
      <option value="all">bezahlt egal</option>
      <option value="yes">bezahlt</option>
      <option value="no">nicht bezahlt</option>
    </select>
    <label class="check"><input type="checkbox" bind:checked={f.cooking} /> Kochhilfe</label>
    <label class="check"><input type="checkbox" bind:checked={f.children} /> mit Kindern</label>
    <button class="btn btn-o" onclick={download} disabled={!shown.length}>CSV-Export</button>
  </div>
  <p class="count">{shown.length} Personen · {paidCount} bezahlt</p>

  {#each shown as r (r.id)}
    <div class="person">
      <div class="top">
        <button class="name" onclick={() => (open = open === r.id ? null : r.id)} aria-expanded={open === r.id}>
          <b>{r.profiles.name}</b>
          <span class="tag" class:lime={r.status === 'confirmed'}>{STATUS_ADMIN[r.status]}</span>
        </button>
        <label class="paid"><input type="checkbox" checked={r.paid} onchange={() => togglePaid(r)} />
          {formatEuro(rowAmount(r, edition!))} bezahlt</label>
      </div>
      {#if open === r.id}
        <div class="answers">
          <div class="row"><span>Mail</span><b>{r.profiles.email}</b></div>
          {#each qs as q (q.key)}
            <div class="row"><span>{q.label}</span><b>{answerText(q, r.answers[q.key]) || '–'}</b></div>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <p class="muted">Keine Treffer.</p>
  {/each}
</main>

<style>
  .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 10px; }
  .filters .input { width: auto; padding: 9px 10px; }
  .filters .btn { width: auto; padding: 10px 16px; font-size: 12px; }
  .check { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 14px; }
  .count { font-weight: 700; font-size: 14px; }
  .person { border-top: 2px solid var(--ink); padding: 10px 0; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .name { background: none; border: 0; padding: 0; cursor: pointer; text-align: left; display: flex; gap: 8px; align-items: center; font-size: 16px; }
  .paid { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 14px; white-space: nowrap; }
  .paid input, .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .answers { max-width: 560px; margin-top: 8px; }
  .muted { opacity: .7; }
</style>
```

- [ ] **Step 2: App** – Import `import OrgaList from './pages/OrgaList.svelte';`, Zweig (Orga = helper oder admin):
```svelte
{:else if route.name === 'orga-list' && (auth.profile?.role === 'helper' || auth.profile?.role === 'admin')}
  <OrgaList />
```

- [ ] **Step 3: Prüfen** `npm run check`; Screenshot als `helper` mit `tools/setup-pool.mjs` (legt Anmeldungen an) → Liste mit Mara/Tobi/Testi, Bezahlt-Haken klickbar; CSV-Knopf löst Download aus (im Smoke nur Sichtprüfung).
- [ ] **Step 4: Commit** `git add src && git commit -m "Teilnehmerliste für die Orga: Filter, Bezahlt-Haken, CSV"`

---

### Task 10: Einstellungen (Ausgabe, Bank, Texte, Fragen, Mail-Texte)

**Files:**
- Create: `src/pages/AdminSettings.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `validateEdition`, `normalizeIban`, `EditionForm`, `makeQuestion`, `DEFAULT_MAILS`, `MailKind`, `MailTemplate`, `FormConfig`, `<AdminTabs>`

- [ ] **Step 1: Seite**

`src/pages/AdminSettings.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, type Edition } from '../lib/data';
  import { normalizeIban, validateEdition, type EditionForm } from '../lib/core/settings.ts';
  import { makeQuestion } from '../lib/core/form.ts';
  import { DEFAULT_MAILS } from '../lib/core/mail.ts';
  import type { FormConfig, MailKind, MailTemplate, QuestionType } from '../lib/core/types.ts';

  let edition = $state<Edition | null>(null);
  let f = $state<EditionForm | null>(null);
  let reducedOn = $state(false);
  let errors = $state<Record<string, string>>({});
  let msg = $state<{ ok: boolean; text: string } | null>(null);

  let cfg = $state<FormConfig | null>(null);
  let qLabel = $state('');
  let qType = $state<QuestionType>('text');
  let qOptions = $state('');
  let qRequired = $state(false);
  let qError = $state<string | null>(null);
  let qMsg = $state<string | null>(null);

  const KINDS: { kind: MailKind; label: string }[] = [
    { kind: 'registered', label: 'Anmeldung eingegangen' },
    { kind: 'confirmed', label: 'Du bist dabei' },
    { kind: 'waitlist', label: 'Warteliste' },
  ];
  let mails = $state<Record<MailKind, MailTemplate> | null>(null);
  let mailMsg = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    const e = edition;
    f = {
      title: e.title, starts_on: e.starts_on, ends_on: e.ends_on, location: e.location, address: e.address,
      capacity: e.capacity, price_regular: Number(e.price_regular),
      price_reduced: e.price_reduced === null ? null : Number(e.price_reduced), reduced_label: e.reduced_label,
      returning_deadline: e.returning_deadline, cancel_fee_after: e.cancel_fee_after,
      bank_recipient: e.bank_recipient, bank_iban: e.bank_iban, payment_reference_pattern: e.payment_reference_pattern,
      reminder_days_before: e.reminder_days_before, info_md: e.info_md, faq_md: e.faq_md,
    };
    reducedOn = e.price_reduced !== null;
    cfg = $state.snapshot(e.form_config) as FormConfig;
    mails = {
      registered: e.mail_templates?.registered ?? DEFAULT_MAILS.registered,
      confirmed: e.mail_templates?.confirmed ?? DEFAULT_MAILS.confirmed,
      waitlist: e.mail_templates?.waitlist ?? DEFAULT_MAILS.waitlist,
    };
  });

  async function saveEdition(ev: SubmitEvent) {
    ev.preventDefault();
    msg = null;
    const form: EditionForm = {
      ...f!,
      price_reduced: reducedOn ? Number(f!.price_reduced ?? 0) : null,
      returning_deadline: f!.returning_deadline || null,
      cancel_fee_after: f!.cancel_fee_after || null,
      bank_iban: normalizeIban(f!.bank_iban),
    };
    errors = validateEdition(form);
    if (Object.keys(errors).length) { msg = { ok: false, text: 'Bitte die markierten Felder prüfen.' }; return; }
    const { error } = await supabase.from('editions').update(form).eq('id', edition!.id);
    msg = error ? { ok: false, text: 'Speichern hat nicht geklappt.' } : { ok: true, text: 'Gespeichert.' };
    if (!error) f = form;
  }

  async function saveCfg(next: FormConfig) {
    const { error } = await supabase.from('editions').update({ form_config: next }).eq('id', edition!.id);
    if (error) { qMsg = 'Speichern hat nicht geklappt.'; return false; }
    cfg = next;
    qMsg = 'Gespeichert.';
    return true;
  }

  async function addQuestion(ev: SubmitEvent) {
    ev.preventDefault();
    const r = makeQuestion(crypto.randomUUID().slice(0, 8), qLabel, qType, qOptions, qRequired);
    qError = r.error ?? null;
    if (!r.question) return;
    if (await saveCfg({ ...cfg!, custom: [...cfg!.custom, r.question] })) {
      qLabel = ''; qOptions = ''; qRequired = false; qType = 'text';
    }
  }

  async function saveMails() {
    const { error } = await supabase.from('editions').update({ mail_templates: mails }).eq('id', edition!.id);
    mailMsg = error ? 'Speichern hat nicht geklappt.' : 'Mail-Texte gespeichert.';
  }

  const TYPE_LABEL: Record<QuestionType, string> = { text: 'Text', bool: 'Ja/Nein', choice: 'Auswahl' };
  const FIXED: { key: keyof FormConfig['fixed']; label: string }[] = [
    { key: 'cooking', label: 'Kochhilfe' }, { key: 'children', label: 'Kinder' },
    { key: 'reduced', label: 'Ermäßigung' }, { key: 'notes', label: 'Anmerkungen' },
  ];
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Einstellungen</h1>
  <AdminTabs active="settings" />

  {#if f && cfg && mails}
    <form onsubmit={saveEdition} novalidate>
      <h2>Ausgabe</h2>
      <label class="label" for="t">Titel</label>
      <input id="t" class="input" bind:value={f.title} />
      {#if errors.title}<p class="err">{errors.title}</p>{/if}
      <div class="two">
        <div><label class="label" for="s">Start</label><input id="s" class="input" type="date" bind:value={f.starts_on} />
          {#if errors.starts_on}<p class="err">{errors.starts_on}</p>{/if}</div>
        <div><label class="label" for="e">Ende</label><input id="e" class="input" type="date" bind:value={f.ends_on} />
          {#if errors.ends_on}<p class="err">{errors.ends_on}</p>{/if}</div>
      </div>
      <div class="two">
        <div><label class="label" for="l">Ort</label><input id="l" class="input" bind:value={f.location} /></div>
        <div><label class="label" for="a">Adresse</label><input id="a" class="input" bind:value={f.address} /></div>
      </div>
      <div class="two">
        <div><label class="label" for="c">Plätze</label><input id="c" class="input" type="number" min="0" bind:value={f.capacity} />
          {#if errors.capacity}<p class="err">{errors.capacity}</p>{/if}</div>
        <div><label class="label" for="r">Erinnerung (Tage vorher)</label><input id="r" class="input" type="number" min="0" bind:value={f.reminder_days_before} />
          {#if errors.reminder_days_before}<p class="err">{errors.reminder_days_before}</p>{/if}</div>
      </div>
      <div class="two">
        <div><label class="label" for="rd">Stammgast-Frist</label><input id="rd" class="input" type="date" bind:value={f.returning_deadline} /></div>
        <div><label class="label" for="cf">Absage-Stichtag (danach Kosten)</label><input id="cf" class="input" type="date" bind:value={f.cancel_fee_after} /></div>
      </div>

      <h2>Preise</h2>
      <div class="two">
        <div><label class="label" for="pr">Normalpreis (€)</label><input id="pr" class="input" type="number" min="0" step="0.5" bind:value={f.price_regular} />
          {#if errors.price_regular}<p class="err">{errors.price_regular}</p>{/if}</div>
        <div>
          <label class="check"><input type="checkbox" bind:checked={reducedOn} /> Ermäßigung anbieten</label>
          {#if reducedOn}
            <input class="input" type="number" min="0" step="0.5" placeholder="Betrag €" bind:value={f.price_reduced} />
            <input class="input mt" placeholder="für wen, z. B. Studierende" bind:value={f.reduced_label} />
            {#if errors.price_reduced}<p class="err">{errors.price_reduced}</p>{/if}
            {#if errors.reduced_label}<p class="err">{errors.reduced_label}</p>{/if}
          {/if}
        </div>
      </div>

      <h2>Bankdaten</h2>
      <label class="label" for="br">Empfänger</label>
      <input id="br" class="input" bind:value={f.bank_recipient} />
      <label class="label mt" for="bi">IBAN</label>
      <input id="bi" class="input" bind:value={f.bank_iban} autocomplete="off" />
      {#if errors.bank_iban}<p class="err">{errors.bank_iban}</p>{/if}
      <label class="label mt" for="vz">Verwendungszweck</label>
      <input id="vz" class="input" bind:value={f.payment_reference_pattern} />
      <p class="hint">Platzhalter: {'{jahr}'}, {'{name}'}, {'{titel}'}</p>

      <h2>Texte</h2>
      <label class="label" for="im">Infotext (Anfahrt, Mitbringen …)</label>
      <textarea id="im" class="input" rows="8" bind:value={f.info_md}></textarea>
      <label class="label mt" for="fq">FAQ</label>
      <textarea id="fq" class="input" rows="8" bind:value={f.faq_md}></textarea>
      <p class="hint">Markdown: ## Überschrift, **fett**, - Liste, [Linktext](https://…)</p>

      <button class="btn save" type="submit">Einstellungen speichern</button>
      {#if msg}<p class={msg.ok ? 'notice' : 'err'} role="status">{msg.text}</p>{/if}
    </form>

    <h2>Formularfragen</h2>
    <form class="box" onsubmit={addQuestion} novalidate>
      <label class="label" for="ql">Neue Frage</label>
      <input id="ql" class="input" bind:value={qLabel} placeholder="z. B. Wie reist du an?" />
      <div class="chips" role="radiogroup" aria-label="Typ">
        {#each Object.entries(TYPE_LABEL) as [t, l]}
          <label class="chip" class:on={qType === t}><input type="radio" name="qt" value={t} bind:group={qType} />{l}</label>
        {/each}
      </div>
      {#if qType === 'choice'}
        <input class="input" bind:value={qOptions} placeholder="Optionen, mit Komma getrennt" />
      {/if}
      {#if qType !== 'bool'}<label class="check"><input type="checkbox" bind:checked={qRequired} /> Pflichtfeld</label>{/if}
      <button class="btn" type="submit">Frage hinzufügen</button>
      {#if qError}<p class="err">{qError}</p>{/if}
    </form>
    <div class="qlist">
      {#each FIXED as fx}
        <label class="check"><input type="checkbox" checked={cfg.fixed[fx.key]}
          onchange={(ev) => saveCfg({ ...cfg!, fixed: { ...cfg!.fixed, [fx.key]: ev.currentTarget.checked } })} />
          {fx.label} <span class="tag">fest</span></label>
      {/each}
      {#each cfg.custom as q (q.id)}
        <div class="q">
          <span><b>{q.label}</b> <span class="tag">{TYPE_LABEL[q.type]}</span>{q.required ? ' *' : ''}
            {#if q.options}<small>({q.options.join(', ')})</small>{/if}</span>
          <button class="lnk" onclick={() => saveCfg({ ...cfg!, custom: cfg!.custom.filter((x) => x.id !== q.id) })}>entfernen</button>
        </div>
      {/each}
      {#if qMsg}<p class="notice" role="status">{qMsg}</p>{/if}
    </div>

    <h2>Mail-Texte</h2>
    <p class="hint">Platzhalter: {'{name} {titel} {zeitraum} {betrag} {empfaenger} {iban} {verwendungszweck} {portal_link} {login_link}'}</p>
    {#each KINDS as k (k.kind)}
      <div class="box">
        <span class="label">{k.label}</span>
        <input class="input" bind:value={mails[k.kind].subject} aria-label="Betreff {k.label}" />
        <textarea class="input" rows="7" bind:value={mails[k.kind].body} aria-label="Text {k.label}"></textarea>
        <button class="lnk" onclick={() => (mails![k.kind] = { ...DEFAULT_MAILS[k.kind] })}>Standardtext wiederherstellen</button>
      </div>
    {/each}
    <button class="btn save" onclick={saveMails}>Mail-Texte speichern</button>
    {#if mailMsg}<p class="notice" role="status">{mailMsg}</p>{/if}
  {/if}
</main>

<style>
  form, .qlist, .box { max-width: 680px; }
  .two { display: grid; gap: 12px; margin-top: 14px; }
  @media (min-width: 700px) { .two { grid-template-columns: 1fr 1fr; } }
  .mt { margin-top: 12px; }
  form > .label { margin-top: 14px; }
  .hint { font-size: 13px; opacity: .75; margin: 6px 0 0; }
  .save { margin-top: 24px; width: auto; padding: 13px 22px; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 700; margin: 8px 0; }
  .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .box { display: grid; gap: 10px; padding: 14px; border: 2.5px solid var(--ink); margin-bottom: 14px; }
  .box .btn { width: auto; justify-self: start; padding: 11px 18px; }
  .chips { display: flex; gap: 8px; }
  .chip { border: 2.5px solid var(--ink); border-radius: 4px; padding: 6px 12px; font-weight: 800; cursor: pointer; }
  .chip.on { background: var(--ink); color: #fff; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .q { display: flex; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; justify-self: start; }
  .notice { margin-top: 12px; }
</style>
```

- [ ] **Step 2: App** – Import `import AdminSettings from './pages/AdminSettings.svelte';`, Zweig:
```svelte
{:else if route.name === 'admin-settings' && auth.profile?.role === 'admin'}
  <AdminSettings />
```

- [ ] **Step 3: Prüfen** `npm run check` → 0 Fehler/Warnungen. Lokal als `admin` Screenshot; im Browser auf der **Test-Ausgabe** prüfen ist nicht möglich (Seite nimmt die aktive) → nur Ansicht prüfen, **nicht speichern** (echte Ausgabe 2027 gehört der Orga). Speichern deckt der RLS-Test (Task 13) ab.
- [ ] **Step 4: Commit** `git add src && git commit -m "Admin-Einstellungen: Ausgabe, Preise, Bank, Texte, Fragen, Mail-Texte"`

---

### Task 11: Ablaufplan pflegen + Rollen vergeben

**Files:**
- Create: `src/pages/AdminSchedule.svelte`, `src/pages/AdminRoles.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `loadSchedule`, `groupSchedule`, `daysOf`, `formatDayLabel`, `ScheduleItem`, `<AdminTabs>`, `auth.profile.id`

- [ ] **Step 1: Ablaufplan-Seite**

`src/pages/AdminSchedule.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadSchedule, type Edition } from '../lib/data';
  import { groupSchedule, type ScheduleItem } from '../lib/core/schedule.ts';
  import { daysOf, formatDayLabel } from '../lib/core/dates.ts';

  let edition = $state<Edition | null>(null);
  let items = $state<ScheduleItem[]>([]);
  let day = $state('');
  let time = $state('');
  let title = $state('');
  let description = $state('');
  let failed = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    day = edition.starts_on;
    await load();
  });
  async function load() { items = await loadSchedule(edition!.id); }

  const days = $derived(groupSchedule(items));
  const allDays = $derived(edition ? daysOf(edition.starts_on, edition.ends_on) : []);

  async function add(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    if (!title.trim()) { failed = 'Bitte einen Titel eintragen.'; return; }
    const sort = Math.max(-1, ...items.filter((i) => i.day === day).map((i) => i.sort)) + 1;
    const { error } = await supabase.from('schedule_items').insert({
      edition_id: edition!.id, day, time: time.trim(), title: title.trim(), description: description.trim(), sort,
    });
    if (error) { failed = 'Speichern hat nicht geklappt.'; return; }
    time = ''; title = ''; description = '';
    await load();
  }

  async function remove(id: string) {
    await supabase.from('schedule_items').delete().eq('id', id);
    await load();
  }

  /** Mit dem Nachbarn tauschen; sort wird dabei auf die Listenposition normalisiert. */
  async function move(list: ScheduleItem[], idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const order = [...list];
    [order[idx], order[j]] = [order[j], order[idx]];
    await Promise.all(order.map((it, n) => supabase.from('schedule_items').update({ sort: n }).eq('id', it.id)));
    await load();
  }
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Ablaufplan</h1>
  <AdminTabs active="schedule" />

  <form class="box" onsubmit={add} novalidate>
    <span class="label">Neuer Punkt</span>
    <div class="two">
      <select class="input" bind:value={day} aria-label="Tag">
        {#each allDays as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
      </select>
      <input class="input" bind:value={time} placeholder="Uhrzeit, z. B. 18:00" aria-label="Uhrzeit" />
    </div>
    <input class="input" bind:value={title} placeholder="Titel, z. B. Abendessen" aria-label="Titel" />
    <textarea class="input" rows="3" bind:value={description} placeholder="Beschreibung (optional, Markdown)" aria-label="Beschreibung"></textarea>
    <button class="btn" type="submit">Hinzufügen</button>
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  </form>

  {#each days as d (d.day)}
    <h2>{d.label}</h2>
    {#each d.items as i, idx (i.id)}
      <div class="item">
        <span><b>{i.time}</b> {i.title}</span>
        <span class="acts">
          <button class="lnk" aria-label="nach oben" disabled={idx === 0} onclick={() => move(d.items, idx, -1)}>↑</button>
          <button class="lnk" aria-label="nach unten" disabled={idx === d.items.length - 1} onclick={() => move(d.items, idx, 1)}>↓</button>
          <button class="lnk" onclick={() => remove(i.id)}>löschen</button>
        </span>
      </div>
    {/each}
  {:else}
    <p class="muted">Noch keine Punkte.</p>
  {/each}
</main>

<style>
  .box { display: grid; gap: 10px; padding: 14px; border: 2.5px solid var(--ink); max-width: 680px; margin-bottom: 10px; }
  .box .btn { width: auto; justify-self: start; padding: 11px 18px; }
  .two { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
  .item { display: flex; justify-content: space-between; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .acts { display: flex; gap: 10px; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 14px; }
  .lnk:disabled { opacity: .3; cursor: default; }
  .muted { opacity: .7; }
</style>
```

- [ ] **Step 2: Rollen-Seite**

`src/pages/AdminRoles.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import type { Profile } from '../lib/session.svelte';

  const ROLE_LABEL = { participant: 'Teilnehmer', helper: 'Orga-Helfer', admin: 'Admin' } as const;
  let people = $state<Profile[]>([]);
  let q = $state('');
  let msg = $state<string | null>(null);

  onMount(async () => {
    const { data } = await supabase.from('profiles').select('id, name, email, role');
    people = ((data ?? []) as Profile[]).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  });

  const shown = $derived(people.filter((p) =>
    !q.trim() || `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase())));

  async function setRole(p: Profile, role: Profile['role']) {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', p.id);
    msg = error ? 'Das hat nicht geklappt.' : `${p.name} ist jetzt ${ROLE_LABEL[role]}.`;
    if (!error) people = people.map((x) => (x.id === p.id ? { ...x, role } : x));
  }
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Rollen</h1>
  <AdminTabs active="roles" />
  <p class="expl"><b>Orga-Helfer</b> sehen alle Angaben, setzen Bezahlt-Haken und schreiben Neuigkeiten. <b>Admins</b> dürfen alles. Deine eigene Rolle kannst du hier nicht ändern.</p>
  <input class="input search" bind:value={q} placeholder="Name oder Mail suchen" aria-label="Suchen" />
  {#if msg}<p class="notice" role="status">{msg}</p>{/if}
  {#each shown as p (p.id)}
    <div class="person">
      <span><b>{p.name}</b><small>{p.email}</small></span>
      <select class="input" value={p.role} disabled={p.id === auth.profile?.id} aria-label="Rolle von {p.name}"
        onchange={(e) => setRole(p, e.currentTarget.value as Profile['role'])}>
        {#each Object.entries(ROLE_LABEL) as [r, l]}<option value={r}>{l}</option>{/each}
      </select>
    </div>
  {/each}
</main>

<style>
  .expl { font-size: 14px; max-width: 680px; }
  .search { max-width: 420px; margin-bottom: 12px; }
  .person { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .person small { display: block; font-size: 13px; opacity: .7; }
  .person .input { width: auto; padding: 8px 10px; }
</style>
```

- [ ] **Step 3: App** – Imports `AdminSchedule`, `AdminRoles`, Zweige:
```svelte
{:else if route.name === 'admin-schedule' && auth.profile?.role === 'admin'}
  <AdminSchedule />
{:else if route.name === 'admin-roles' && auth.profile?.role === 'admin'}
  <AdminRoles />
```

- [ ] **Step 4: Prüfen** `npm run check`; Screenshots als `admin` von `#/admin/ablauf` und `#/admin/rollen` (Wegwerf-Admin sieht eigenes Select gesperrt). Keine echten Rollen/Punkte ändern.
- [ ] **Step 5: Commit** `git add src && git commit -m "Admin: Ablaufplan pflegen, Rollen vergeben"`

---

### Task 12: Rundmail – Edge Function `broadcast` + Seite

**Files:**
- Create: `supabase/functions/broadcast/index.ts`, `src/pages/AdminBroadcast.svelte`
- Modify: `src/App.svelte`, `package.json`, `tests/functions/functions.test.ts`

**Interfaces:**
- Consumes: `recipientsFor`, `GROUPS`, `GROUP_LABEL`, `RecipientRow`, `mailVars`, `renderTemplate`, `sendAndLog`, `caller`
- Produces: `POST broadcast { group: Group, subject: string, text: string, as_news?: boolean, edition_id?: string }` → `200 { ok: true, total, sent, failed, skipped }` · `403 { error: 'forbidden' }` · `400 { error: 'bad_group' | 'empty' }` · `404 { error: 'not_found' }`. Ohne `edition_id` = aktive Ausgabe. In Betreff/Text wirken die Mail-Platzhalter pro Person; als Neuigkeit wird `{name}` zu „zusammen“.

- [ ] **Step 1: Failing test** – an `tests/functions/functions.test.ts` anhängen:
```ts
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
```
(`afterAll` muss aus `vitest` importiert sein – ist es schon. Die Test-Ausgabe löscht per Cascade Anmeldung, Neuigkeit und mail_log.)

- [ ] **Step 2: Run** `npm run test:rls` → broadcast-Tests FAIL (Function fehlt → 404)

- [ ] **Step 3: Function**

`supabase/functions/broadcast/index.ts`:
```ts
import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { GROUPS, recipientsFor, type Group, type RecipientRow } from '../../../src/lib/core/broadcast.ts';
import { mailVars } from '../../../src/lib/core/mail.ts';
import { renderTemplate } from '../../../src/lib/core/template.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

serve(async (req) => {
  const me = await caller(req);
  if (!me || me.role !== 'admin') return json({ error: 'forbidden' }, 403);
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
```

`package.json` → `deploy:functions`: `"supabase functions deploy register set-status delete-account bgg broadcast --no-verify-jwt --use-api --yes"`

- [ ] **Step 4: Deployen + Test** 
```bash
npx supabase functions deploy broadcast --no-verify-jwt --use-api --yes
npm run test:rls
```
Expected: alle grün, inkl. 3 broadcast-Tests. Danach prüfen, dass nichts übrig ist:
`npx supabase db query --remote --read-only "select count(*) from editions where slug like 'bc-%'"` → 0.

- [ ] **Step 5: Seite**

`src/pages/AdminBroadcast.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, type Edition } from '../lib/data';
  import { GROUPS, GROUP_LABEL, recipientsFor, type Group, type RecipientRow } from '../lib/core/broadcast.ts';
  import { mailVars } from '../lib/core/mail.ts';
  import { renderTemplate } from '../lib/core/template.ts';

  let edition = $state<Edition | null>(null);
  let rows = $state<RecipientRow[]>([]);
  let group = $state<Group>('confirmed');
  let subject = $state('');
  let text = $state('Moin {name},\n\n\n\nBis bald!\nDie Lomitz-Orga');
  let asNews = $state(false);
  let confirm = $state(false);
  let sending = $state(false);
  let result = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    const { data } = await supabase.from('registrations')
      .select('profile_id, status, paid, is_orga, answers, amount, profiles(name, email, role)').eq('edition_id', edition.id);
    rows = (data ?? []) as unknown as RecipientRow[];
  });

  const list = $derived(recipientsFor(group, rows));
  const preview = $derived.by(() => {
    if (!edition || !list.length) return null;
    const r = list[0];
    const vars = mailVars(edition, { name: r.profiles.name, amount: Number(r.amount ?? edition.price_regular), portalLink: location.origin + location.pathname });
    return { to: r.profiles.name, subject: renderTemplate(subject, vars), text: renderTemplate(text, vars) };
  });

  async function send() {
    sending = true;
    const r = await callFunction<{ ok?: boolean; total?: number; sent?: number; failed?: number; error?: string }>(
      'broadcast', { group, subject, text, as_news: asNews }).catch(() => ({ ok: false }));
    sending = false;
    confirm = false;
    result = r.ok
      ? `Verschickt: ${r.sent} von ${r.total}.${r.failed ? ` ⚠ ${r.failed} fehlgeschlagen (siehe Mail-Protokoll).` : ''}`
      : 'Das hat nicht geklappt.';
  }
</script>

<Nav active="admin-broadcast" />
<main class="page">
  <h1 class="h-display">Rundmail</h1>
  <div class="form">
    <label class="label" for="g">An</label>
    <select id="g" class="input" bind:value={group}>
      {#each GROUPS as g}<option value={g}>{GROUP_LABEL[g]} ({recipientsFor(g, rows).length})</option>{/each}
    </select>
    <label class="label" for="s">Betreff</label>
    <input id="s" class="input" bind:value={subject} />
    <label class="label" for="t">Text</label>
    <textarea id="t" class="input" rows="10" bind:value={text}></textarea>
    <p class="hint">Platzhalter: {'{name} {titel} {zeitraum} {betrag} {empfaenger} {iban} {verwendungszweck} {portal_link}'}</p>
    <label class="check"><input type="checkbox" bind:checked={asNews} /> zusätzlich als Neuigkeit veröffentlichen</label>
  </div>

  {#if preview}
    <h2>Vorschau (für {preview.to})</h2>
    <div class="preview"><b>{preview.subject}</b><pre>{preview.text}</pre></div>
  {/if}

  {#if result}<p class="notice" role="status">{result}</p>{/if}
  {#if !confirm}
    <button class="btn send" disabled={!list.length || !subject.trim() || !text.trim()} onclick={() => (confirm = true)}>
      An {list.length} {list.length === 1 ? 'Person' : 'Personen'} senden
    </button>
  {:else}
    <div class="really">
      <span>Wirklich an {list.length} {list.length === 1 ? 'Person' : 'Personen'} ({GROUP_LABEL[group]}) senden?</span>
      <button class="btn" disabled={sending} onclick={send}>{sending ? 'Sendet …' : 'Ja, senden'}</button>
      <button class="btn btn-o" disabled={sending} onclick={() => (confirm = false)}>Abbrechen</button>
    </div>
  {/if}
</main>

<style>
  .form { display: grid; gap: 6px; max-width: 680px; }
  .form .label { margin-top: 10px; }
  .hint { font-size: 13px; opacity: .75; margin: 4px 0 0; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 700; margin-top: 10px; }
  .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .preview { border: 2.5px solid var(--ink); padding: 14px; max-width: 680px; }
  .preview pre { font-family: var(--font); white-space: pre-wrap; margin: 10px 0 0; }
  .send { width: auto; padding: 13px 22px; margin-top: 20px; }
  .really { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 20px; padding: 12px; background: rgba(207, 232, 74, .35); font-weight: 600; max-width: 680px; }
  .really .btn { width: auto; padding: 10px 16px; }
</style>
```

- [ ] **Step 6: App** – Import `import AdminBroadcast from './pages/AdminBroadcast.svelte';`, Zweig:
```svelte
{:else if route.name === 'admin-broadcast' && auth.profile?.role === 'admin'}
  <AdminBroadcast />
```

- [ ] **Step 7: Prüfen** `npm run check`; Screenshot als `admin` → Gruppen mit Zählern, Vorschau erscheint erst bei Empfängern. **Nicht senden** (aktive Ausgabe = echt).
- [ ] **Step 8: Commit** `git add supabase/functions/broadcast src package.json tests/functions && git commit -m "Rundmail: Edge Function broadcast mit Gruppen, Vorschau und Neuigkeit"`

---

### Task 13: RLS-Tests für M4-Regeln

**Files:**
- Modify: `tests/rls/rls.test.ts`

**Interfaces:**
- Consumes: bestehendes Setup (`users`, `regs`, `editionId`, `service`) aus `tests/rls/rls.test.ts`

Die Regeln existieren schon (Migrationen 0002/0004). Diese Tests sichern ab, dass die M4-Seiten genau so funktionieren dürfen – und nicht weiter.

- [ ] **Step 1: Tests** – an `tests/rls/rls.test.ts` anhängen:
```ts
describe('M4: Einstellungen, Ablauf, Neuigkeiten, Rollen', () => {
  it('Teilnehmer und Helfer ändern keine Ausgabe, Admin schon', async () => {
    for (const r of ['participant', 'helper'] as const) {
      const { data } = await users[r].client.from('editions').update({ title: 'gehackt' }).eq('id', editionId).select('id');
      expect(data ?? []).toHaveLength(0);
    }
    const { data, error } = await users.admin.client.from('editions')
      .update({ title: 'RLS-Test neu', form_config: { fixed: { cooking: false, children: true, reduced: false, notes: true }, custom: [] } })
      .eq('id', editionId).select('title');
    expect(error).toBeNull();
    expect(data).toEqual([{ title: 'RLS-Test neu' }]);
  });
  it('Ablaufpunkte: nur Admin legt an', async () => {
    const row = { edition_id: editionId, day: '2030-01-01', time: '18:00', title: 'Essen', sort: 0 };
    const p = await users.participant.client.from('schedule_items').insert(row);
    expect(p.error?.code).toBe('42501');
    const h = await users.helper.client.from('schedule_items').insert(row);
    expect(h.error?.code).toBe('42501');
    const a = await users.admin.client.from('schedule_items').insert(row).select('id');
    expect(a.error).toBeNull();
    expect(a.data).toHaveLength(1);
  });
  it('Neuigkeiten: Helfer schreibt, Teilnehmer nicht, alle lesen', async () => {
    const p = await users.participant.client.from('news').insert({ edition_id: editionId, title: 'x', author_id: users.participant.id });
    expect(p.error?.code).toBe('42501');
    const h = await users.helper.client.from('news')
      .insert({ edition_id: editionId, title: 'Hallo', author_id: users.helper.id }).select('id').single();
    expect(h.error).toBeNull();
    const { data } = await users.participant.client.from('news').select('title').eq('id', h.data!.id);
    expect(data).toEqual([{ title: 'Hallo' }]);
  });
  it('Rollen: Helfer vergibt keine, Admin schon', async () => {
    const h = await users.helper.client.from('profiles').update({ role: 'helper' }).eq('id', users.participant.id).select('id');
    expect(h.data ?? []).toHaveLength(0);
    const a = await users.admin.client.from('profiles').update({ role: 'helper' }).eq('id', users.participant.id).select('role');
    expect(a.data).toEqual([{ role: 'helper' }]);
    await service.from('profiles').update({ role: 'participant' }).eq('id', users.participant.id);
  });
  it('Helfer sieht alle Profile (für die Teilnehmerliste), Teilnehmer nur sich', async () => {
    const h = await users.helper.client.from('profiles').select('id').in('id', [users.participant.id, users.admin.id]);
    expect(h.data).toHaveLength(2);
    const p = await users.participant.client.from('profiles').select('id').in('id', [users.helper.id, users.admin.id]);
    expect(p.data ?? []).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run** `npm run test:rls` → alle grün. Falls ein Test rot ist: **Regel fehlt wirklich** → Migration `20261207000011_…sql` schreiben (ausdrücklich granten), `npx supabase db push --remote --yes`, erneut testen.
- [ ] **Step 3: Commit** `git add tests/rls && git commit -m "RLS-Tests für Einstellungen, Ablauf, Neuigkeiten, Rollen"`

---

### Task 14: Gesamtprüfung, Deploy, Stand

**Files:**
- Modify: `docs/STAND.md`

- [ ] **Step 1: Alles grün**
```bash
npm run check && npm test && npm run build && npm run test:rls
```
Expected: 0 Fehler/Warnungen, alle Tests grün, Build ok.

- [ ] **Step 2: Push** (Pages-Action baut und deployt)
```bash
gh auth switch --user pluviodev
git -c credential.helper= -c "credential.helper=!gh auth git-credential" push
gh auth switch --user JHFinalHQ
```
Warten, bis die Action durch ist: `gh run list -R pluviodev/lomitz -L 1` → `completed success`.

- [ ] **Step 3: Live-Smoke** gegen `https://pluviodev.github.io/lomitz/` mit `tools/shot-as.mjs` (Wegwerf-Nutzer, nur ansehen, nichts speichern):
  - `participant` → `#/info`, `#/neuigkeiten` (kein Formular)
  - `helper` → `#/orga/teilnehmer`, `#/neuigkeiten` (Formular sichtbar), `#/admin/einstellungen` → NotFound
  - `admin` → `#/admin/einstellungen`, `#/admin/ablauf`, `#/admin/rollen`, `#/admin/rundmail`
  Jeweils `SMOKE OK`, keine Konsolenfehler; Screenshots kurz ansehen.
  Danach: `select count(*) from auth.users where email like '%@example.com'` → 0.

- [ ] **Step 4: STAND.md** – M4 in die Tabelle „Fertig“ aufnehmen (Info/Ablauf/FAQ/Wer ist dabei, Neuigkeiten, Teilnehmerliste + CSV + Bezahlt, Einstellungen inkl. Fragen und Mail-Texte, Ablaufplan, Rollen, Rundmail), „Nächste Schritte“ → M5 an erster Stelle. Commit + Push wie Step 2.

---

## Self-Review

- **Spec-Abdeckung M4:** Einstellungen (Titel, Termin, Ort/Adresse, Plätze, Preise + Ermäßigung, Fristen, Bankdaten, Verwendungszweck, Infotext, FAQ, Erinnerung) → Task 10. Formularfragen (fest an/aus, eigene Text/Ja-Nein/Auswahl) → Task 5+10. Mail-Vorlagen anpassbar → Task 10. Ablaufplan anlegen/sortieren/löschen → Task 11. Info/FAQ/Ablauf/Teilnehmernamen → Task 7. Neuigkeiten → Task 8. Teilnehmerliste, Filter (Status, bezahlt, Kochhilfe, Kinder), Bezahlt-Haken, Export → Task 9. Rundmail (Gruppen, Vorschau, einzeln, mail_log, optional Neuigkeit) → Task 4+12. Rollen → Task 11.
- **Bewusst nicht in M4 (M5):** Erinnerungsmail/pg_cron, ICS, neue Ausgabe, Restgeld-Wahl, „Mail erneut senden“ bei Fehlern (Spec §6), XLSX (CSV mit BOM reicht für Excel).
- **Typen:** `OrgaRow`/`RecipientRow`/`ScheduleItem`/`EditionForm`/`News` je einmal definiert und so in Seiten und Function benutzt.
