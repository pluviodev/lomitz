# Meilenstein 5 – Rund machen: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **jh-Vorgabe:** keine Subagents → Ausführung **inline** mit superpowers:executing-plans.

**Goal:** Das Portal ist komplett übergabefähig und auf dem Handy rundum benutzbar: automatische Erinnerungsmail vor dem Wochenende, Kalender-Datei, neue Ausgabe per Knopf, Restgeld-Wahl nach dem Event, „Mail erneut senden“ bei Versandfehlern und eine Anleitung für den Orga-Chef.

**Architecture:** Reine Logik (Fälligkeit der Erinnerung, Restgeld-Zeitpunkt, ICS, letzter Mail-Fehler) als Core-Funktionen mit Vitest. Neue Edge Function `reminder` – täglich von **pg_cron** über **pg_net** aufgerufen, abgesichert mit einem Geheimnis aus dem **Vault** (Header `x-cron-secret`, Gegenstück als Function-Secret `CRON_SECRET`); Admins können sie für eine bestimmte Ausgabe auslösen (Test). Neue Ausgabe als SQL-Funktion `new_edition` (Admin-only, kopiert Einstellungen, Fragen, Mail-Texte und den Ablaufplan mit verschobenen Daten). `set-status` lernt `resend`.

**Tech Stack:** wie M1–M4b, dazu pg_cron, pg_net, Supabase Vault.

**Spec:** §3 (Restgeld, Kalender-Datei, Neue Ausgabe), §5 `reminder`, §6 „Mailversand schlägt fehl“, §9 Punkt 5.

## Global Constraints

- Alles aus M1–M4b.
- **Keine echten Mails im Test:** Tests nur mit Test-Ausgaben und `@example.com` (wird nie verschickt). Die echte Ausgabe 2027 nicht ändern, nicht aktivieren/deaktivieren.
- Erinnerung **genau einmal** pro Ausgabe (`editions.reminder_sent_at`), nur an „dabei“, frühestens `reminder_days_before` Tage vor Start, nicht mehr ab Starttag. Für 2027 (Start 11.03.) also frühestens am 04.03.2027 – vorher geht nichts raus.
- Geheimnisse (`CRON_SECRET`) nur per Shell-Variable erzeugen und setzen, **nie anzeigen**, nie ins Repo.
- Datum immer in Berliner Zeit (`berlinDate`).
- `new_edition` im Test nur mit `p_activate = false`.
- Migrationsnummer `20261209000012`.

## Dateistruktur (neu/geändert)

```
src/lib/core/dates.ts (+test)        + addDays
src/lib/core/deadlines.ts (+test)    + reminderDue, leftoverOpen
src/lib/core/ics.ts (+test)          buildIcs
src/lib/core/mail.ts (+test)         + Vorlage 'reminder', Platzhalter {ort}, lastMailProblem
src/lib/core/types.ts                MailKind + 'reminder'
src/lib/core/participants.ts (+test) + Spalte Restgeld, OrgaRow.leftover_choice
supabase/migrations/20261209000012_m5.sql   reminder_sent_at, new_edition, pg_cron/pg_net, Cron-Job
supabase/functions/reminder/index.ts
supabase/functions/set-status/index.ts      + resend
src/lib/data.ts                      Registration + leftover_choice
src/pages/Info.svelte                Knopf Kalender-Datei
src/pages/Home.svelte                Restgeld-Wahl
src/pages/OrgaList.svelte            Restgeld anzeigen
src/pages/AdminSettings.svelte       Mail-Text Erinnerung, Neue Ausgabe
src/pages/AdminAdmission.svelte      Mail-Fehler + erneut senden
docs/ORGA-ANLEITUNG.md               Übergabe an den Orga-Chef
tests/rls/rls.test.ts, tests/functions/functions.test.ts
package.json                         deploy:functions + reminder
```

---

### Task 1: Core – Fristen für Erinnerung und Restgeld

**Files:**
- Modify: `src/lib/core/dates.ts`, `src/lib/core/dates.test.ts`, `src/lib/core/deadlines.ts`, `src/lib/core/deadlines.test.ts`

**Interfaces:**
- Produces: `addDays(iso: string, n: number): string`, `reminderDue(today: string, e: { starts_on: string; reminder_days_before: number; reminder_sent_at: string | null }): boolean`, `leftoverOpen(now: Date, e: { ends_on: string }): boolean`

- [ ] **Step 1: Failing tests**

An `src/lib/core/dates.test.ts` (Import um `addDays` ergänzen):
```ts
describe('addDays', () => {
  it('vor und zurück, über Monats- und Jahresgrenzen', () => {
    expect(addDays('2027-03-11', -7)).toBe('2027-03-04');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
  });
});
```
An `src/lib/core/deadlines.test.ts` (Import um `leftoverOpen, reminderDue` ergänzen):
```ts
describe('reminderDue', () => {
  const e = { starts_on: '2027-03-11', reminder_days_before: 7, reminder_sent_at: null };
  it('ab X Tagen vorher bis zum Vortag', () => {
    expect(reminderDue('2027-03-03', e)).toBe(false);
    expect(reminderDue('2027-03-04', e)).toBe(true);
    expect(reminderDue('2027-03-10', e)).toBe(true);
    expect(reminderDue('2027-03-11', e)).toBe(false);
  });
  it('nur einmal', () => {
    expect(reminderDue('2027-03-05', { ...e, reminder_sent_at: '2027-03-04T08:00:00Z' })).toBe(false);
  });
  it('0 Tage = aus', () => {
    expect(reminderDue('2027-03-10', { ...e, reminder_days_before: 0 })).toBe(false);
  });
});

describe('leftoverOpen', () => {
  it('erst nach dem letzten Tag (Berliner Zeit)', () => {
    expect(leftoverOpen(new Date('2027-03-14T21:00:00Z'), { ends_on: '2027-03-14' })).toBe(false);
    expect(leftoverOpen(new Date('2027-03-14T23:30:00Z'), { ends_on: '2027-03-14' })).toBe(true);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/dates.test.ts src/lib/core/deadlines.test.ts` → FAIL

- [ ] **Step 3: Implementation**

An `src/lib/core/dates.ts`:
```ts
export function addDays(iso: string, n: number): string {
  const { d, m, y } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10);
}
```
An `src/lib/core/deadlines.ts` (Import `import { addDays } from './dates.ts';`):
```ts
/** Erinnerung fällig: noch nicht verschickt, ab X Tagen vor Start, spätestens am Vortag. X = 0 → aus. */
export function reminderDue(
  today: string, e: { starts_on: string; reminder_days_before: number; reminder_sent_at: string | null },
): boolean {
  if (e.reminder_sent_at || e.reminder_days_before <= 0) return false;
  return today >= addDays(e.starts_on, -e.reminder_days_before) && today < e.starts_on;
}

/** Restgeld-Wahl erst nach dem letzten Tag. */
export function leftoverOpen(now: Date, e: { ends_on: string }): boolean {
  return berlinDate(now.toISOString()) > e.ends_on;
}
```

- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `git commit -m "Core: Fristen für Erinnerung und Restgeld"`

---

### Task 2: Core – Kalender-Datei (ICS)

**Files:**
- Create: `src/lib/core/ics.ts`, `src/lib/core/ics.test.ts`

**Interfaces:**
- Consumes: `ScheduleItem`, `addDays`
- Produces: `buildIcs(e: { slug: string; title: string; starts_on: string; ends_on: string; location: string; address: string }, items: ScheduleItem[], stamp: string): string` – `stamp` im Format `YYYYMMDDTHHMMSSZ` (für feste Tests). Ein Ganztags-Termin für das Wochenende, plus je ein 1-Stunden-Termin für Ablaufpunkte mit Uhrzeit (`18:00`, `9.30`). Zeiten „schwebend“ (ohne Zeitzone = Ortszeit).

- [ ] **Step 1: Failing tests**

`src/lib/core/ics.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildIcs } from './ics.ts';
import type { ScheduleItem } from './schedule.ts';

const e = { slug: '2027', title: 'Lomitz 2027', starts_on: '2027-03-11', ends_on: '2027-03-14', location: 'LOMIZIL', address: 'Lomitz, Wendland' };
const item = (id: string, day: string, time: string, title: string): ScheduleItem =>
  ({ id, edition_id: 'e', day, time, title, description: '', sort: 0 });
const ics = buildIcs(e, [item('a', '2027-03-11', '18:00', 'Abendessen; mit Suppe'), item('b', '2027-03-12', 'nachmittags', 'Turnier'), item('c', '2027-03-13', '23.30', 'Nachtspiel')], '20261209T100000Z');
const lines = ics.split('\r\n');

describe('buildIcs', () => {
  it('Rahmen, CRLF', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('Ganztags-Termin fürs Wochenende, Ende exklusiv', () => {
    expect(lines).toContain('UID:lomitz-2027@pluviodev.github.io');
    expect(lines).toContain('DTSTART;VALUE=DATE:20270311');
    expect(lines).toContain('DTEND;VALUE=DATE:20270315');
    expect(lines).toContain('SUMMARY:Lomitz 2027');
    expect(lines).toContain('LOCATION:LOMIZIL\\, Lomitz\\, Wendland');
    expect(lines).toContain('DTSTAMP:20261209T100000Z');
  });
  it('Ablaufpunkte mit Uhrzeit als 1-Stunden-Termin, Sonderzeichen maskiert', () => {
    expect(lines).toContain('DTSTART:20270311T180000');
    expect(lines).toContain('DTEND:20270311T190000');
    expect(lines).toContain('SUMMARY:Abendessen\\; mit Suppe');
    expect(lines).toContain('DTSTART:20270313T233000');
    expect(lines).toContain('DTEND:20270314T003000');
  });
  it('Punkte ohne Uhrzeit kommen nicht als eigener Termin', () => {
    expect(ics).not.toContain('Turnier');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
  });
});
```

- [ ] **Step 2: Run** → FAIL

- [ ] **Step 3: Implementation**

`src/lib/core/ics.ts`:
```ts
import { addDays } from './dates.ts';
import type { ScheduleItem } from './schedule.ts';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (iso: string) => iso.replace(/-/g, '');

/** Zeile auf 75 Zeichen falten (Fortsetzung beginnt mit Leerzeichen). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 75) { out.push(rest.slice(0, 75)); rest = ' ' + rest.slice(75); }
  out.push(rest);
  return out.join('\r\n');
}

function localStamp(day: string, minutes: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + minutes * 60_000).toISOString();
  return `${t.slice(0, 4)}${t.slice(5, 7)}${t.slice(8, 10)}T${t.slice(11, 13)}${t.slice(14, 16)}00`;
}

export function buildIcs(
  e: { slug: string; title: string; starts_on: string; ends_on: string; location: string; address: string },
  items: ScheduleItem[], stamp: string,
): string {
  const where = [e.location, e.address].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lomitz//Portal//DE', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:lomitz-${e.slug}@pluviodev.github.io`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(e.starts_on)}`, `DTEND;VALUE=DATE:${ymd(addDays(e.ends_on, 1))}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(where)}`, 'END:VEVENT',
  ];
  for (const i of items) {
    const t = i.time.trim().match(/^(\d{1,2})[:.](\d{2})/);
    if (!t) continue;
    const start = Number(t[1]) * 60 + Number(t[2]);
    lines.push(
      'BEGIN:VEVENT', `UID:lomitz-${e.slug}-${i.id}@pluviodev.github.io`, `DTSTAMP:${stamp}`,
      `DTSTART:${localStamp(i.day, start)}`, `DTEND:${localStamp(i.day, start + 60)}`,
      `SUMMARY:${esc(i.title)}`, `LOCATION:${esc(where)}`,
      ...(i.description.trim() ? [`DESCRIPTION:${esc(i.description.trim())}`] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
```

- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `git commit -m "Core: Kalender-Datei (ICS)"`

---

### Task 3: Core – Erinnerungs-Mail, Mail-Fehler, Restgeld-Spalte

**Files:**
- Modify: `src/lib/core/types.ts`, `src/lib/core/mail.ts`, `src/lib/core/mail.test.ts`, `src/lib/core/participants.ts`, `src/lib/core/participants.test.ts`

**Interfaces:**
- Produces: `MailKind = 'registered' | 'confirmed' | 'waitlist' | 'reminder'`; `DEFAULT_MAILS.reminder`; `mailVars` liefert zusätzlich `ort` (Ort + Adresse); `interface MailLogRow { to_profile_id: string | null; kind: string; error: string | null; sent_at: string }`; `lastMailProblem(logs: MailLogRow[], profileId: string): MailLogRow | null` (letzte Status-Mail der Person – `registered`/`confirmed`/`waitlist` – mit echtem Fehler; Testadressen zählen nicht); `OrgaRow.leftover_choice: 'refund' | 'donate' | null`; Export-Spalte „Restgeld“ nach „Bezahlt“.

- [ ] **Step 1: Failing tests**

An `src/lib/core/mail.test.ts` – im Objekt `e` oben `location: 'LOMIZIL', address: 'Lomitz, Wendland',` ergänzen und anhängen (Import um `lastMailProblem` ergänzen):
```ts
describe('Erinnerung und Ort', () => {
  it('{ort} aus Ort und Adresse, Erinnerung ohne offene Platzhalter', () => {
    const v = mailVars(e, { name: 'Mara', portalLink: 'https://x/' });
    expect(v.ort).toBe('LOMIZIL, Lomitz, Wendland');
    const m = buildMail('reminder', null, v);
    expect(m.subject).toContain('Lomitz 2027');
    expect(m.text).toContain('LOMIZIL, Lomitz, Wendland');
    expect(m.text).not.toMatch(/\{[a-z_]+\}/);
  });
});

describe('lastMailProblem', () => {
  const log = (p: string, kind: string, error: string | null, sent_at: string) => ({ to_profile_id: p, kind, error, sent_at });
  it('letzte Status-Mail mit Fehler', () => {
    const logs = [log('p', 'registered', null, '2027-01-01T10:00:00Z'), log('p', 'confirmed', 'SMTP kaputt', '2027-01-05T10:00:00Z')];
    expect(lastMailProblem(logs, 'p')?.kind).toBe('confirmed');
  });
  it('später erfolgreich → kein Problem; Rundmails und Testadressen zählen nicht', () => {
    expect(lastMailProblem([log('p', 'confirmed', 'x', '2027-01-05T10:00:00Z'), log('p', 'confirmed', null, '2027-01-06T10:00:00Z')], 'p')).toBeNull();
    expect(lastMailProblem([log('p', 'broadcast', 'x', '2027-01-05T10:00:00Z')], 'p')).toBeNull();
    expect(lastMailProblem([log('p', 'confirmed', 'Testadresse, nicht verschickt', '2027-01-05T10:00:00Z')], 'p')).toBeNull();
    expect(lastMailProblem([], 'p')).toBeNull();
  });
});
```
In `src/lib/core/participants.test.ts` im `exportTable`-Test die Erwartungen ersetzen:
```ts
    expect(t[0]).toEqual(['Name', 'Mail', 'Status', 'Gruppe', 'Betrag', 'Bezahlt', 'Restgeld',
      'Ich helfe beim Kochen mit', 'Kinder, die mitkommen', 'Anmerkungen (z. B. Unverträglichkeiten)']);
    expect(t[1]).toEqual(['Mara', 'mara@x.de', 'Dabei', 'Stammgast', '80', 'ja', 'spenden', 'ja', '1', 'vegan']);
    expect(t[2]).toEqual(['Lu', 'lu@x.de', 'Dabei', 'Orga', '62,5', 'nein', '', 'nein', '', '']);
```
und bei der Zeile `row('Mara', { is_returning: true, paid: true, answers: …` zusätzlich `leftover_choice: 'donate',` setzen; in der Fabrik `row` den Standard `leftover_choice: null,` ergänzen.

- [ ] **Step 2: Run** `npx vitest run src/lib/core/mail.test.ts src/lib/core/participants.test.ts` → FAIL

- [ ] **Step 3: Implementation**

`src/lib/core/types.ts`: `export type MailKind = 'registered' | 'confirmed' | 'waitlist' | 'reminder';` und in `EditionCore` nach `location: string;` ergänzen: `address: string;`

`src/lib/core/mail.ts`:
- in `DEFAULT_MAILS` ergänzen:
```ts
  reminder: {
    subject: 'Bald geht’s los – {titel}',
    body:
      'Moin {name},\n\nbald ist es so weit: {titel} ({zeitraum}) in {ort}.\n\n' +
      'Ablaufplan, Infos zur Anreise und alle Spiele findest du im Portal: {portal_link}\n' +
      'Pack deine Spiele ein!' + GRUSS,
  },
```
- `MailEdition`-Typ um `'location' | 'address'` erweitern und in `mailVars` ergänzen: `ort: [e.location, e.address].filter(Boolean).join(', '),`
- anhängen:
```ts
export interface MailLogRow { to_profile_id: string | null; kind: string; error: string | null; sent_at: string }

const STATUS_MAILS = ['registered', 'confirmed', 'waitlist'];

/** Letzte Status-Mail der Person, falls sie wirklich nicht rausging (Testadressen zählen nicht). */
export function lastMailProblem(logs: MailLogRow[], profileId: string): MailLogRow | null {
  const last = logs
    .filter((l) => l.to_profile_id === profileId && STATUS_MAILS.includes(l.kind))
    .sort((a, b) => b.sent_at.localeCompare(a.sent_at))[0];
  return last?.error && !last.error.startsWith('Testadresse') ? last : null;
}
```

`src/lib/core/participants.ts`:
- in `OrgaRow`: `leftover_choice: 'refund' | 'donate' | null;`
- Konstante `const LEFTOVER = { refund: 'zurück', donate: 'spenden' } as const;`
- in `exportTable` Kopf nach `'Bezahlt'` → `'Restgeld'`, Zeile nach `r.paid ? 'ja' : 'nein'` → `r.leftover_choice ? LEFTOVER[r.leftover_choice] : ''`.

- [ ] **Step 4: Run** `npm test` → alle grün; `npm run check` → 0 Fehler (AdminSettings: `mails`-Record braucht jetzt `reminder` → wird in Task 6 ergänzt; falls `check` hier meckert, Task-6-Zeile sofort mitziehen: `reminder: e.mail_templates?.reminder ?? { ...DEFAULT_MAILS.reminder },`).
- [ ] **Step 5: Commit** `git commit -m "Core: Erinnerungs-Mail, Mail-Fehler, Restgeld im Export"`

---

### Task 4: Datenbank – Neue Ausgabe, Erinnerungs-Merker, Cron

**Files:**
- Create: `supabase/migrations/20261209000012_m5.sql`
- Modify: `tests/rls/rls.test.ts`

**Interfaces:**
- Produces: `editions.reminder_sent_at timestamptz`; RPC `new_edition(p_source uuid, p_slug text, p_title text, p_starts date, p_ends date, p_activate boolean) returns uuid`; Cron-Job `lomitz-reminder` (täglich 07:00 UTC) ruft `…/functions/v1/reminder` mit Header `x-cron-secret` aus Vault-Secret `lomitz_cron_secret`.

- [ ] **Step 1: Failing tests** – an `tests/rls/rls.test.ts` anhängen:
```ts
describe('Neue Ausgabe', () => {
  const made: string[] = [];
  afterAll(async () => {
    for (const id of made) await service.from('editions').delete().eq('id', id);
  });
  const args = (slug: string) => ({
    p_source: editionId, p_slug: slug, p_title: 'Kopie', p_starts: '2031-01-01', p_ends: '2031-01-02', p_activate: false,
  });

  it('nur Admin', async () => {
    const { error } = await users.helper.client.rpc('new_edition', args(`copy-h-${stamp}`));
    expect(error?.code).toBe('42501');
  });
  it('kopiert Einstellungen und verschiebt den Ablaufplan', async () => {
    await service.from('schedule_items').insert({ edition_id: editionId, day: '2030-01-02', time: '10:00', title: 'Frühstück', sort: 1 });
    const { data: id, error } = await users.admin.client.rpc('new_edition', args(`copy-a-${stamp}`));
    expect(error).toBeNull();
    made.push(id as string);
    const { data: ed } = await service.from('editions').select('title, is_active, form_config, starts_on').eq('id', id).single();
    expect(ed).toMatchObject({ title: 'Kopie', is_active: false, starts_on: '2031-01-01' });
    const { data: src } = await service.from('editions').select('form_config').eq('id', editionId).single();
    expect(ed!.form_config).toEqual(src!.form_config);
    const { data: items } = await service.from('schedule_items').select('day, title').eq('edition_id', id).order('day');
    expect(items!.map((i) => i.day)).toContain('2031-01-02');
  });
  it('Kurzname muss neu sein', async () => {
    const { error } = await users.admin.client.rpc('new_edition', args(`copy-a-${stamp}`));
    expect(error?.code).toBe('23505');
  });
});
```
(Die Test-Ausgabe startet am 2030-01-01 → Verschiebung um 365 Tage; der Punkt vom 2030-01-02 landet am 2031-01-02.)

- [ ] **Step 2: Run** `npm run test:rls` → „Neue Ausgabe“ FAIL (Funktion fehlt).

- [ ] **Step 3: Migration**

`supabase/migrations/20261209000012_m5.sql`:
```sql
-- M5: Erinnerung einmalig, neue Ausgabe per Knopf, täglicher Cron für die Erinnerung.

alter table public.editions add column reminder_sent_at timestamptz;

create function public.new_edition(
  p_source uuid, p_slug text, p_title text, p_starts date, p_ends date, p_activate boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  src public.editions;
  new_id uuid;
  shift int;
begin
  if not public.is_admin() then raise exception 'Nur Admin' using errcode = '42501'; end if;
  select * into src from public.editions where id = p_source;
  if not found then raise exception 'not_found'; end if;
  if p_ends < p_starts then raise exception 'Ende vor Start' using errcode = '22023'; end if;
  shift := p_starts - src.starts_on;
  if p_activate then update public.editions set is_active = false where is_active; end if;
  insert into public.editions (
    slug, title, starts_on, ends_on, location, address, capacity, price_regular, price_reduced, reduced_label,
    returning_deadline, cancel_fee_after, bank_recipient, bank_iban, payment_reference_pattern,
    info_md, faq_md, reminder_days_before, form_config, mail_templates, is_active)
  values (
    trim(p_slug), trim(p_title), p_starts, p_ends, src.location, src.address, src.capacity, src.price_regular,
    src.price_reduced, src.reduced_label, src.returning_deadline + shift, src.cancel_fee_after + shift,
    src.bank_recipient, src.bank_iban, src.payment_reference_pattern, src.info_md, src.faq_md,
    src.reminder_days_before, src.form_config, src.mail_templates, p_activate)
  returning id into new_id;
  insert into public.schedule_items (edition_id, day, time, title, description, sort)
    select new_id, day + shift, time, title, description, sort from public.schedule_items where edition_id = p_source;
  return new_id;
end $$;

revoke all on function public.new_edition(uuid, text, text, date, date, boolean) from public, anon;
grant execute on function public.new_edition(uuid, text, text, date, date, boolean) to authenticated;

-- Täglicher Aufruf der Erinnerungs-Function. Das Geheimnis liegt im Vault (nicht im Repo).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule('lomitz-reminder', '0 7 * * *', $cron$
  select net.http_post(
    url := 'https://pfoyyhgxpkjibhuoexiu.supabase.co/functions/v1/reminder',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'lomitz_cron_secret')),
    body := '{}'::jsonb)
$cron$);
```

- [ ] **Step 4: Anwenden + testen**
```bash
npx supabase db push --remote --yes
npm run test:rls
```
Expected: alle grün. Danach prüfen:
`npx supabase db query --remote --read-only "select jobname, schedule from cron.job"` → `lomitz-reminder | 0 7 * * *`.

- [ ] **Step 5: Commit** `git commit -m "DB: neue Ausgabe per Funktion, Erinnerungs-Merker, täglicher Cron"`

---

### Task 5: Edge Function `reminder` + Geheimnis + `set-status` resend

**Files:**
- Create: `supabase/functions/reminder/index.ts`
- Modify: `supabase/functions/set-status/index.ts`, `package.json`, `tests/functions/functions.test.ts`

**Interfaces:**
- `POST reminder` mit Header `x-cron-secret` (= `CRON_SECRET`) → aktive Ausgabe; **oder** als Admin mit `{ edition_id }` → diese Ausgabe. Antwort `{ ok: true, due: false }` oder `{ ok: true, due: true, total, sent, failed, skipped }`. Sonst `403`.
- `POST set-status { registration_id, resend: true }` (Admin) → schickt die Mail zum **aktuellen** Status erneut (nur `confirmed`/`waitlist`), Antwort wie bisher mit `mail`.

- [ ] **Step 1: Failing tests** – an `tests/functions/functions.test.ts` anhängen:
```ts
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
```

- [ ] **Step 2: Run** `npm run test:rls` → neue Tests FAIL.

- [ ] **Step 3: Function `reminder`**

`supabase/functions/reminder/index.ts`:
```ts
import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { berlinDate } from '../../../src/lib/core/admission.ts';
import { reminderDue } from '../../../src/lib/core/deadlines.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

const CRON_SECRET = Deno.env.get('CRON_SECRET');

serve(async (req) => {
  const fromCron = !!CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET;
  let editionId: string | null = null;
  if (!fromCron) {
    const me = await caller(req);
    if (!me || me.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const b = await req.json().catch(() => ({}));
    if (typeof b.edition_id === 'string') editionId = b.edition_id;
  }

  const q = service.from('editions').select('*');
  const { data: ed } = await (editionId ? q.eq('id', editionId) : q.eq('is_active', true)).maybeSingle();
  if (!ed) return json({ error: 'not_found' }, 404);
  const edition = ed as EditionCore & { id: string; reminder_days_before: number; reminder_sent_at: string | null };
  if (!reminderDue(berlinDate(new Date().toISOString()), edition)) return json({ ok: true, due: false });

  // Erst markieren, dann senden: ein zweiter Lauf parallel schickt nichts doppelt.
  const { data: claimed } = await service.from('editions').update({ reminder_sent_at: new Date().toISOString() })
    .eq('id', edition.id).is('reminder_sent_at', null).select('id');
  if (!claimed?.length) return json({ ok: true, due: false });

  const { data } = await service.from('registrations')
    .select('profile_id, amount, profiles(name, email)').eq('edition_id', edition.id).eq('status', 'confirmed');
  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const r of (data ?? []) as unknown as { profile_id: string; amount: number | null; profiles: { name: string; email: string } }[]) {
    const m = buildMail('reminder', edition.mail_templates,
      mailVars(edition, { name: r.profiles.name, amount: Number(r.amount ?? edition.price_regular), portalLink: SITE_URL }));
    counts[await sendAndLog({ editionId: edition.id, kind: 'reminder', toProfileId: r.profile_id, to: r.profiles.email, subject: m.subject, text: m.text })]++;
  }
  return json({ ok: true, due: true, total: data?.length ?? 0, ...counts });
});
```

- [ ] **Step 4: `set-status` resend** – in `supabase/functions/set-status/index.ts`:
- Zeile `const { registration_id, status } = await req.json().catch(() => ({}));` ersetzen durch
```ts
  const { registration_id, status: wanted, resend } = await req.json().catch(() => ({}));
```
- danach (vor der `ALLOWED`-Prüfung) den Datensatz laden; die Prüfung so umstellen:
```ts
  const { data: reg } = await service.from('registrations')
    .select('id, status, edition_id, profile_id, amount, profiles(name, email)').eq('id', registration_id).maybeSingle();
  if (!reg) return json({ error: 'not_found' }, 404);
  const status = resend === true ? reg.status : wanted;
  if (!ALLOWED.includes(status)) return json({ error: 'bad_status' }, 400);
```
(die bisherige zweite `reg`-Abfrage und ihre `not_found`-Zeile entfernen)
- die Bedingung `if (reg.status !== status) {` ersetzen durch `if (reg.status !== status || resend === true) {`, und das Status-Update darin nur ausführen, wenn sich der Status ändert:
```ts
    if (reg.status !== status) {
      const { error } = await service.from('registrations').update({ status, cancelled_at: null }).eq('id', reg.id);
      if (error) throw error;
    }
```

`package.json` → `deploy:functions`: `… bgg broadcast reminder --no-verify-jwt …`

- [ ] **Step 5: Geheimnis setzen (ohne Anzeige) + deployen**
```bash
CS=$(openssl rand -hex 32)
F="$SCRATCH/cron.env"; printf 'CRON_SECRET=%s\n' "$CS" > "$F"
npx supabase secrets set --env-file "$F" --remote=pfoyyhgxpkjibhuoexiu --yes | grep -v -i secret=; rm -f "$F"
npx supabase db query --remote "select vault.create_secret('$CS', 'lomitz_cron_secret')" > /dev/null && echo vault-ok
unset CS
npx supabase functions deploy reminder set-status --no-verify-jwt --use-api --yes
```
(`$SCRATCH` = Scratchpad-Ordner. Ausgaben nie mit dem Wert anzeigen.)

- [ ] **Step 6: Testen**
`npm run test:rls` → alle grün. Cron-Weg prüfen ohne Mail: `select net.http_post(...)` nicht manuell auslösen; stattdessen nach dem nächsten 07:00-UTC-Lauf `select status_code from net._http_response order by created desc limit 1` → `200` (Antwort `due:false`, weil 2027 noch nicht fällig). Für heute reicht: `select count(*) from vault.decrypted_secrets where name = 'lomitz_cron_secret'` → 1.

- [ ] **Step 7: Commit** `git commit -m "Function reminder (Cron + Admin-Test), set-status kann Mail erneut senden"`

---

### Task 6: Admin-Oberfläche – Erinnerungs-Text, Neue Ausgabe, Mail erneut senden

**Files:**
- Modify: `src/pages/AdminSettings.svelte`, `src/pages/AdminAdmission.svelte`

- [ ] **Step 1: Mail-Text Erinnerung** – in `AdminSettings.svelte`:
- `KINDS` um `{ kind: 'reminder', label: 'Erinnerung vor dem Wochenende' }` ergänzen.
- im `mails`-Objekt in `onMount`: `reminder: e.mail_templates?.reminder ?? { ...DEFAULT_MAILS.reminder },`
- Platzhalter-Hinweis um `{ort}` ergänzen.

- [ ] **Step 2: Neue Ausgabe** – in `AdminSettings.svelte` Script ergänzen:
```ts
  let nSlug = $state('');
  let nTitle = $state('');
  let nStart = $state('');
  let nEnd = $state('');
  let nConfirm = $state(false);
  let nMsg = $state<string | null>(null);

  function prefillNew() {
    const next = String(Number(edition!.starts_on.slice(0, 4)) + 1);
    nSlug = next;
    nTitle = edition!.title.replace(/\d{4}/, next);
    nStart = next + edition!.starts_on.slice(4);
    nEnd = next + edition!.ends_on.slice(4);
  }

  async function createEdition() {
    nMsg = null;
    if (!nSlug.trim() || !nTitle.trim() || !nStart || !nEnd || nEnd < nStart) { nMsg = 'Bitte Kurzname, Titel und gültigen Zeitraum eintragen.'; return; }
    const { error } = await supabase.rpc('new_edition', {
      p_source: edition!.id, p_slug: nSlug, p_title: nTitle, p_starts: nStart, p_ends: nEnd, p_activate: true,
    });
    if (error) { nMsg = error.code === '23505' ? 'Den Kurznamen gibt es schon.' : 'Anlegen hat nicht geklappt.'; nConfirm = false; return; }
    location.reload();
  }
```
und in `onMount` nach dem Setzen von `edition` den Aufruf `prefillNew();`.
Markup am Seitenende (vor `{/if}` des Hauptblocks):
```svelte
    <h2>Neue Ausgabe</h2>
    <div class="box">
      <p class="hint">Legt die nächste Ausgabe an und macht sie aktiv. Übernommen werden Einstellungen, Bankdaten, Texte, Formularfragen, Mail-Texte und der Ablaufplan (auf die neuen Tage verschoben). Anmeldungen, Einladungslinks und mitgebrachte Spiele starten leer; Sammlungen und Accounts bleiben. Die alte Ausgabe bleibt für Admins gespeichert.</p>
      <div class="two">
        <div><label class="label" for="ns">Kurzname</label><input id="ns" class="input" bind:value={nSlug} /></div>
        <div><label class="label" for="nt">Titel</label><input id="nt" class="input" bind:value={nTitle} /></div>
        <div><label class="label" for="na">Start</label><input id="na" class="input" type="date" bind:value={nStart} /></div>
        <div><label class="label" for="ne">Ende</label><input id="ne" class="input" type="date" bind:value={nEnd} /></div>
      </div>
      {#if !nConfirm}
        <button class="btn" onclick={() => (nConfirm = true)}>Neue Ausgabe anlegen</button>
      {:else}
        <p><b>Wirklich?</b> Danach ist „{nTitle}“ aktiv und „{edition?.title}“ archiviert.</p>
        <div class="row-btns">
          <button class="btn" onclick={createEdition}>Ja, anlegen</button>
          <button class="btn btn-o" onclick={() => (nConfirm = false)}>Abbrechen</button>
        </div>
      {/if}
      {#if nMsg}<p class="err" role="alert">{nMsg}</p>{/if}
    </div>
```
Style: `.row-btns { display: flex; gap: 10px; }`

- [ ] **Step 3: Mail erneut senden** – in `AdminAdmission.svelte`:
- Import `import { lastMailProblem, type MailLogRow } from '../lib/core/mail.ts';`
- State `let logs = $state<MailLogRow[]>([]);`
- in `load()` ergänzen:
```ts
    const { data: ml } = await supabase.from('mail_log').select('to_profile_id, kind, error, sent_at').eq('edition_id', edition!.id);
    logs = (ml ?? []) as MailLogRow[];
```
- Funktion:
```ts
  async function resend(r: Row) {
    busy = r.id;
    const res = await callFunction<{ ok?: boolean; mail?: string }>('set-status', { registration_id: r.id, resend: true });
    busy = null;
    message = res.mail === 'sent' ? `Mail an ${r.profiles.name} ist raus.` : '⚠ Mail ging wieder nicht raus.';
    await load();
  }
```
- im Block je Anmeldung unter `.meta`:
```svelte
            {@const problem = lastMailProblem(logs, r.profile_id)}
            {#if problem}
              <div class="mailerr">⚠ Mail ging nicht raus ({problem.error})
                {#if r.status === 'confirmed' || r.status === 'waitlist'}
                  <button class="lnk" disabled={busy === r.id} onclick={() => resend(r)}>erneut senden</button>
                {:else}– bitte selbst Bescheid geben{/if}
              </div>
            {/if}
```
Style: `.mailerr { font-size: 13px; font-weight: 700; color: #9b1c1c; margin-top: 4px; }`

- [ ] **Step 4: Prüfen** `npm run check`; Screenshot `#/admin/einstellungen` als `admin` (unten „Neue Ausgabe“ mit „2028“ vorbelegt – **nicht anlegen**). Zusagen-Seite mit einer Test-Anmeldung + künstlichem `mail_log`-Fehler per Setup-Skript ansehen (Skript im Scratchpad: Anmeldung `confirmed` + `mail_log`-Zeile `kind confirmed, error 'SMTP-Test'`, räumt auf).
- [ ] **Step 5: Commit** `git commit -m "Admin: Erinnerungstext, neue Ausgabe anlegen, Mail erneut senden"`

---

### Task 7: Teilnehmer-Seiten – Kalender-Datei und Restgeld

**Files:**
- Modify: `src/lib/data.ts`, `src/pages/Info.svelte`, `src/pages/Home.svelte`, `src/pages/OrgaList.svelte`

- [ ] **Step 1: Daten** – in `src/lib/data.ts` im Typ `Registration` ergänzen: `leftover_choice: 'refund' | 'donate' | null;`

- [ ] **Step 2: Kalender-Knopf** – in `Info.svelte`:
- Import `import { buildIcs } from '../lib/core/ics.ts';`
- Funktion:
```ts
  function downloadIcs() {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const blob = new Blob([buildIcs(edition!, items, stamp)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lomitz-${edition!.slug}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
```
- nach dem `.facts`-Block: `<button class="btn btn-o ics" onclick={downloadIcs}>In den Kalender (.ics)</button>`; Style `.ics { width: auto; padding: 10px 16px; font-size: 12px; margin-bottom: 18px; }`

- [ ] **Step 3: Restgeld auf „Mein Lomitz“** – in `Home.svelte`:
- Import `leftoverOpen` aus `deadlines.ts` (Zeile mit `cancelFeeApplies` erweitern).
- Script:
```ts
  const showLeftover = $derived(!!reg && !!edition && reg.status === 'confirmed' && leftoverOpen(new Date(), edition));
  async function chooseLeftover(choice: 'refund' | 'donate') {
    const { data, error } = await supabase.from('registrations').update({ leftover_choice: choice })
      .eq('id', reg!.id).select('*').single();
    if (!error) reg = data as Registration;
  }
```
- im Status-Block nach den `.rows`:
```svelte
          {#if showLeftover}
            <div class="leftover">
              <b>Restgeld</b> – falls von deinem Beitrag etwas übrig bleibt:
              <div class="lo-btns">
                <button class="btn" class:btn-o={reg.leftover_choice !== 'refund'} onclick={() => chooseLeftover('refund')}>Zurück überweisen</button>
                <button class="btn" class:btn-o={reg.leftover_choice !== 'donate'} onclick={() => chooseLeftover('donate')}>Spenden</button>
              </div>
            </div>
          {/if}
```
Style: `.leftover { margin-top: 16px; font-size: 14px; } .lo-btns { display: flex; gap: 8px; margin-top: 8px; } .lo-btns .btn { width: auto; padding: 9px 14px; font-size: 12px; }`

- [ ] **Step 4: Restgeld in der Teilnehmerliste** – in `OrgaList.svelte` im aufgeklappten Block nach der Mail-Zeile:
```svelte
          {#if r.leftover_choice}<div class="row"><span>Restgeld</span><b>{r.leftover_choice === 'refund' ? 'zurück' : 'spenden'}</b></div>{/if}
```
(Export hat die Spalte schon über `exportTable`.)

- [ ] **Step 5: Prüfen** `npm run check`; Restgeld-Ansicht per Setup-Skript prüfen, das eine Test-Ausgabe … geht nicht (Seite nimmt die aktive Ausgabe, die noch nicht vorbei ist) → Logik ist über `leftoverOpen`-Tests abgedeckt; Sichtprüfung nur `#/info` (Knopf da) und Download per CDP: `SMOKE_EVAL` klickt den Knopf, keine Konsolenfehler.
- [ ] **Step 6: Commit** `git commit -m "Kalender-Datei auf der Info-Seite, Restgeld-Wahl nach dem Wochenende"`

---

### Task 8: Übergabe-Anleitung für den Orga-Chef

**Files:**
- Create: `docs/ORGA-ANLEITUNG.md`

- [ ] **Step 1:** Anleitung in einfachem Deutsch, ohne Technik, gegliedert nach dem Jahresablauf:
  1. **Vorbereiten:** Einstellungen (Termin, Plätze, Preis/Ermäßigung, Fristen, **Bankdaten**, Infotext, FAQ), Formularfragen, Mail-Texte (Platzhalter erklären), Ablaufplan, Rollen (Helfer/Admin).
  2. **Einladen:** Einladungslinks (Orga-Team / Stammgast / Normal, maximale Nutzung, sperren, löschen), Link verschicken.
  3. **Zusagen:** Reihenfolge-Regel, „Dabei“/„Warteliste“ (Mail geht automatisch), Nachrücker-Vorschlag, ⚠ bei Mail-Fehlern + „erneut senden“, Anmeldung löschen.
  4. **Bis zum Wochenende:** Teilnehmerliste, Bezahlt-Haken, CSV (Kochliste), Neuigkeiten, Rundmail (Gruppen, Vorschau, „auch als Neuigkeit“), automatische Erinnerung (wann, an wen, Text in Einstellungen).
  5. **Nach dem Wochenende:** Restgeld-Wahl der Teilnehmer in der Teilnehmerliste/CSV.
  6. **Nächstes Jahr:** „Neue Ausgabe“ – was übernommen wird, was leer startet.
  7. **Für Teilnehmer erklärt:** Login per Link oder Passwort, Meine Angaben, Absagen + Kostenregel, Spiele & Sammlung (sichtbar schalten, Wünsche).
  8. **Wenn etwas hakt:** „Gerade nicht erreichbar“ → jh Bescheid geben; Login-Link abgelaufen → neuen anfordern; Mails landen im Spam → Absender in Kontakte.
- [ ] **Step 2: Commit** `git commit -m "Anleitung für den Orga-Chef"`

---

### Task 9: Handy-Check aller Seiten (jh 09.12.: „90 % nutzen das Handy“)

**Files:**
- Create: `tools/mobile-check.mjs`
- Modify: je nach Befund die betroffenen Seiten/Komponenten (nur CSS/Markup)

**Ziel:** Jede Seite funktioniert auf 390 px Breite ohne seitliches Scrollen, Knöpfe sind fingergroß (mind. ~40 px hoch), nichts wird abgeschnitten, Texte passen.

- [ ] **Step 1: Prüfskript** `tools/mobile-check.mjs` – ruft für eine Liste `[rolle, pfad]` `tools/shot-as.mjs` mit `SMOKE_MOBILE=1` und einem `SMOKE_EVAL` auf, das Folgendes in den Seitentext schreibt und so ausgibt:
```js
// SMOKE_EVAL-Inhalt: meldet Elemente, die breiter als der Bildschirm sind, und zu kleine Knöpfe
(() => {
  const vw = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > vw + 1)
    .filter((el) => !el.closest('.items, .tabs')) // waagerecht scrollende Leisten sind gewollt
    .slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
  const small = [...document.querySelectorAll('button, a.btn, select, input[type=checkbox]')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.height < 24; })
    .slice(0, 5).map((el) => `${el.tagName.toLowerCase()}:${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}`);
  const out = document.createElement('pre');
  out.textContent = `MOBILE scrollWidth=${document.documentElement.scrollWidth} vw=${vw} wide=[${wide}] small=[${small}]`;
  document.body.append(out);
})()
```
Seitenliste: `participant`: `/`, `/spiele`, `/spiele/neu`, `/sammlung`, `/info`, `/neuigkeiten`, `/angaben`; `helper`: `/orga/teilnehmer`, `/neuigkeiten`; `admin`: `/admin/zusagen`, `/admin/einladungen`, `/admin/rundmail`, `/admin/einstellungen`, `/admin/ablauf`, `/admin/rollen`; ohne Login: Portal `/` und Einladung mit ungültigem Code. Mit `tools/setup-pool.mjs` als Testdaten, damit Listen gefüllt sind.

- [ ] **Step 2: Laufen lassen** (lokal gegen `npx vite --port 5199`) → für jede Seite `scrollWidth == vw` und `wide=[]` erwartet. Screenshots jeder Seite ansehen (Text abgeschnitten? Knöpfe zu eng? Formularfelder zu schmal?).
- [ ] **Step 3: Befunde beheben** – nur CSS/Markup, mobil zuerst (Basis-Styles für schmal, `@media (min-width: …)` für breit). Typische Kandidaten: zweispaltige Raster (`.two`) auf schmal einspaltig, Zeilen mit Name + Aktionen (`flex-wrap: wrap`), lange Mailadressen (`overflow-wrap: anywhere`), Filterleisten, Knöpfe mit `min-height: 40px`.
- [ ] **Step 4:** Prüfskript erneut → alle sauber; `npm run check`.
- [ ] **Step 5: Commit** `git commit -m "Handy-Check: alle Seiten auf 390 px ohne Überlauf"`

---

### Task 10: Gesamtprüfung, Deploy, Aufräumen, Stand

- [ ] **Step 1:** `npm run check && npm test && npm run build && npm run test:rls` → alles grün.
- [ ] **Step 2:** Push (pluviodev), Pages-Action abwarten.
- [ ] **Step 3: Live-Smoke** (`tools/shot-as.mjs` mit `SMOKE_MOBILE=1`, Wegwerf-Nutzer): `participant` → `#/`, `#/info` (Kalender-Knopf), `#/spiele`, `#/sammlung`; `helper` → `#/orga/teilnehmer`, `#/neuigkeiten`; `admin` → `#/admin/einstellungen` (Neue Ausgabe sichtbar), `#/admin/zusagen`, `#/admin/rundmail`, `#/admin/einladungen`. Alle `SMOKE OK`, keine Konsolenfehler.
- [ ] **Step 4: Aufräumen prüfen** – Zählung je Tabelle: nur echte Ausgabe 2027, 2 Profile (Jan, Lukas), sonst 0 (`invites, registrations, collection_games, brought_games, game_wishes, game_interest, news, schedule_items, mail_log, games`), `auth.users` = 2, keine Ausgaben mit `slug` wie `rls-%`, `bc-%`, `rem-%`, `rs-%`, `copy-%`. 2027 unverändert (`reminder_sent_at` null, `is_active` true).
- [ ] **Step 5: STAND.md** – M5 in „Fertig“; „Nächste Schritte“: nur noch jh-Aufgaben (Bankdaten/Infotext eintragen lassen, Zusage-Mail einmal echt testen, deutsche Magic-Link-Vorlage im Dashboard, Anleitung an den Orga-Chef geben). Migration „zuletzt 0012“, Hinweis auf Cron + Vault-Secret `lomitz_cron_secret` / Function-Secret `CRON_SECRET` (beide gleich, neu setzen = beide neu). Commit + Push.

---

## Self-Review

- **Spec-Abdeckung M5:** Erinnerungsmail (§5 `reminder`, einmalig, X Tage vorher, nur „dabei“) → Task 1, 3, 4, 5, Text anpassbar Task 6. ICS (§3 Info) → Task 2, 7. Neue Ausgabe (§3 „Nur Admin“: kopiert Einstellungen, Ablaufplan als Vorlage, Fragen; Anmeldungen leer; alte nur Admin lesbar – Letzteres regelt RLS seit M1) → Task 4, 6. Restgeld (§3 „Mein Lomitz“) → Task 1, 3, 7. Mail-Fehler erneut senden (§6) → Task 3, 5, 6. Fehlerseiten: Ungültiger Link, NotFound, „Gerade nicht erreichbar“ gibt es seit M1/M2 → nur Smoke. Übergabe → Task 8.
- **Bewusst nicht:** Ansicht alter Ausgaben im Admin-Bereich (Daten bleiben, Spec fordert nur „lesbar“; bei Bedarf später). XLSX.
- **Typen:** `MailKind` + `reminder` (Task 3) in Function (Task 5) und Einstellungen (Task 6); `MailLogRow`/`lastMailProblem` (Task 3) in Zusagen (Task 6); `leftover_choice` in `OrgaRow` (Task 3) und `Registration` (Task 7); `EditionCore.address` (Task 3) für `mailVars`/`buildIcs`.
