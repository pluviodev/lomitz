# Meilenstein 2 – Anmeldung: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **jh-Vorgabe:** keine Subagents → Ausführung **inline** mit superpowers:executing-plans.

**Goal:** Einladungslinks → Anmeldeformular (inkl. Admin-Fragen) → Account + Login-Link per Mail; „Mein Lomitz“ mit Status, Beitrag, Überweisungsdaten und Absagen; „Meine Angaben“ inkl. Account löschen; Admin legt Einladungslinks an und sagt zu bzw. setzt auf Warteliste (Stammgast-Vorrang, Nachrücker-Vorschlag, automatische Mails).

**Architecture:** Reine Regeln (Warteliste, Preise, Fristen, Fragen, Mailtexte) in `src/lib/core/`, mit Vitest getestet und **von den Edge Functions direkt importiert** (geprüft 07.12.: `../../../src/lib/core/x.ts` wird beim Deploy mitgebündelt). Schreibende Server-Schritte in drei Edge Functions (`register`, `set-status`, `delete-account`), Platzvergabe atomar in der SQL-Funktion `register_participant`. Mails per Gmail-SMTP (Port 465) aus den Functions, jeder Versuch steht in `mail_log`. Ohne SMTP-Secrets läuft alles, Mails werden dann als „SMTP nicht eingerichtet“ protokolliert.

**Tech Stack:** wie M1; Edge Functions Deno mit `npm:@supabase/supabase-js@2`, `npm:nodemailer@6`; Deploy `supabase functions deploy --use-api --no-verify-jwt` (Auth prüfen die Functions selbst).

**Spec:** `docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md` (§3 Abläufe, §5 Logik/Functions, §6 Fehlerfälle)

## Global Constraints

- Alles aus M1 gilt weiter (Farben, Outfit, kein Baukasten-Look, mobil zuerst, Deutsch, Secrets nie in Repo/Chat/Kommandozeile).
- **Core-Dateien** (`src/lib/core/*.ts`): keine DOM-/Node-/Deno-APIs außer `Intl` und `crypto.getRandomValues`; untereinander **mit `.ts`-Endung** importieren (Deno braucht sie). Frontend importiert Core ebenfalls mit `.ts`.
- Zeitzone für alle Fristen: `Europe/Berlin` (Datum der Anmeldung/Absage in Berliner Zeit gegen das Fristdatum).
- Ungültiger, gesperrter, aufgebrauchter Link und inaktive Ausgabe: **eine** Antwort `{status:'invalid'}`, keine Unterscheidung nach außen.
- Mail schon angemeldet (gleiche Ausgabe): `{status:'already'}`, keine zweite Anmeldung.
- Statusänderung bleibt bestehen, auch wenn die Mail scheitert; Fehler steht in `mail_log.error`.
- Adressen `@example.com` bekommen nie echte Mails (Tests); `mail_log.error = 'Testadresse, nicht verschickt'`.
- Neue Tabellen/Funktionen: Rechte ausdrücklich granten (Supabase macht das nicht automatisch). Sichten nur `select`.
- Edge Functions immer mit `--no-verify-jwt` deployen und Aufrufer selbst prüfen (`caller()`).
- Gmail-SMTP: `smtp.gmail.com:465`, `secure: true` (Port 587 ist in Supabase Edge Functions gesperrt).
- Push mit Workflow-Dateien: `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push` als pluviodev.

## Dateistruktur (neu/geändert)

```
src/lib/core/types.ts            Edition-/Anmeldungs-Typen, Status-Texte
src/lib/core/admission.ts (+test) berlinDate, hasPriority, sortForAdmission, freeSeats, nextFromWaitlist
src/lib/core/money.ts (+test)     amountFor, formatEuro, paymentReference
src/lib/core/deadlines.ts (+test) cancelFeeApplies
src/lib/core/invite.ts (+test)    validateInvite, newInviteCode
src/lib/core/template.ts (+test)  renderTemplate
src/lib/core/form.ts (+test)      buildQuestions, validateAnswers, priceCategoryFrom
src/lib/core/mail.ts (+test)      DEFAULT_MAILS, mailVars, buildMail
src/lib/core/dates.ts (+test)     + formatDateTime
src/lib/router.ts (+test)         + invite, details, admin-invites, admin-admission
src/lib/session.svelte.ts         + profile, refreshProfile
src/lib/data.ts                   activeEdition, myRegistration, callFunction
src/components/Nav.svelte         Rollen-Menü
src/components/QuestionField.svelte
src/pages/Invite.svelte           öffentliches Anmeldeformular
src/pages/Home.svelte             Status-Kachel, Absagen
src/pages/MyDetails.svelte        Meine Angaben, Account löschen
src/pages/AdminInvites.svelte
src/pages/AdminAdmission.svelte
src/styles/base.css               + .page, .notice, .err, .tag
supabase/migrations/20261207000005_register.sql
supabase/functions/_shared/{http,clients,send}.ts
supabase/functions/register/index.ts
supabase/functions/set-status/index.ts
supabase/functions/delete-account/index.ts
tests/rls/rls.test.ts             + register_participant gesperrt
tests/functions/functions.test.ts Integrationstest gegen echtes Projekt
tools/smoke.mjs                   + SMOKE_EVAL
```

---

### Task 1: Core – Typen und Warteliste

**Files:**
- Modify: `tsconfig.json` (`"allowImportingTsExtensions": true` in compilerOptions)
- Create: `src/lib/core/types.ts`, `src/lib/core/admission.ts`
- Test: `src/lib/core/admission.test.ts`

**Interfaces:**
- Produces:
  - `type RegStatus = 'registered'|'confirmed'|'waitlist'|'cancelled'`, `type PriceCategory = 'regular'|'reduced'`
  - `interface EditionCore` (Felder siehe Code), `interface RegCore { id; status; is_returning; registered_at }`
  - `STATUS_LABEL: Record<RegStatus,string>` (Teilnehmersicht), `STATUS_ADMIN: Record<RegStatus,string>`
  - `berlinDate(iso: string): string` (YYYY-MM-DD), `hasPriority(r, e): boolean`, `sortForAdmission<T extends RegCore>(regs: T[], e): T[]` (ohne Abgesagte), `freeSeats(regs, e): number`, `nextFromWaitlist<T extends RegCore>(regs: T[], e): T | null`

- [ ] **Step 1: tsconfig erweitern**

In `tsconfig.json` unter `compilerOptions` ergänzen: `"allowImportingTsExtensions": true,`

- [ ] **Step 2: Typen**

`src/lib/core/types.ts`:
```ts
export type RegStatus = 'registered' | 'confirmed' | 'waitlist' | 'cancelled';
export type PriceCategory = 'regular' | 'reduced';
export type MailKind = 'registered' | 'confirmed' | 'waitlist';
export interface MailTemplate { subject: string; body: string }

export type QuestionType = 'text' | 'bool' | 'choice';
export interface CustomQuestion {
  id: string;
  label: string;
  type: QuestionType;
  options?: string[];
  required?: boolean;
}
export interface FormConfig {
  fixed: { cooking: boolean; children: boolean; reduced: boolean; notes: boolean };
  custom: CustomQuestion[];
}

export interface EditionCore {
  slug: string;
  title: string;
  starts_on: string;
  ends_on: string;
  location: string;
  capacity: number;
  price_regular: number;
  price_reduced: number | null;
  reduced_label: string;
  returning_deadline: string | null;
  cancel_fee_after: string | null;
  bank_recipient: string;
  bank_iban: string;
  payment_reference_pattern: string;
  form_config: FormConfig;
  mail_templates: Partial<Record<MailKind, MailTemplate>> | null;
}

export interface RegCore {
  id: string;
  status: RegStatus;
  is_returning: boolean;
  registered_at: string;
}

export const STATUS_LABEL: Record<RegStatus, string> = {
  registered: 'Angemeldet',
  confirmed: 'Du bist dabei',
  waitlist: 'Warteliste',
  cancelled: 'Abgesagt',
};

export const STATUS_ADMIN: Record<RegStatus, string> = {
  registered: 'Angemeldet',
  confirmed: 'Dabei',
  waitlist: 'Warteliste',
  cancelled: 'Abgesagt',
};
```

- [ ] **Step 3: Failing tests**

`src/lib/core/admission.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { berlinDate, freeSeats, hasPriority, nextFromWaitlist, sortForAdmission } from './admission.ts';
import type { RegCore } from './types.ts';

const ed = { capacity: 2, returning_deadline: '2027-01-31' };
const r = (id: string, status: RegCore['status'], is_returning: boolean, registered_at: string): RegCore =>
  ({ id, status, is_returning, registered_at });

describe('berlinDate', () => {
  it('Winterzeit: 22:59 UTC ist noch derselbe Tag, 23:00 UTC schon der nächste', () => {
    expect(berlinDate('2027-01-31T22:59:59Z')).toBe('2027-01-31');
    expect(berlinDate('2027-01-31T23:00:00Z')).toBe('2027-02-01');
  });
});

describe('hasPriority', () => {
  it('Stammgast bis einschließlich Fristtag (Berliner Zeit)', () => {
    expect(hasPriority(r('a', 'registered', true, '2027-01-31T22:59:59Z'), ed)).toBe(true);
    expect(hasPriority(r('a', 'registered', true, '2027-01-31T23:00:00Z'), ed)).toBe(false);
  });
  it('kein Stammgast oder keine Frist → kein Vorrang', () => {
    expect(hasPriority(r('a', 'registered', false, '2027-01-01T10:00:00Z'), ed)).toBe(false);
    expect(hasPriority(r('a', 'registered', true, '2027-01-01T10:00:00Z'), { returning_deadline: null })).toBe(false);
  });
});

describe('sortForAdmission', () => {
  it('Stammgäste in Frist zuerst, dann alle nach Anmeldezeit, Abgesagte raus', () => {
    const regs = [
      r('neu-frueh', 'registered', false, '2027-01-02T10:00:00Z'),
      r('stamm-spaet', 'registered', true, '2027-02-05T10:00:00Z'),
      r('stamm', 'registered', true, '2027-01-20T10:00:00Z'),
      r('weg', 'cancelled', true, '2027-01-01T10:00:00Z'),
    ];
    expect(sortForAdmission(regs, ed).map((x) => x.id)).toEqual(['stamm', 'neu-frueh', 'stamm-spaet']);
  });
  it('verändert die Eingabe nicht', () => {
    const regs = [r('b', 'registered', false, '2027-01-02T10:00:00Z'), r('a', 'registered', false, '2027-01-01T10:00:00Z')];
    sortForAdmission(regs, ed);
    expect(regs[0].id).toBe('b');
  });
});

describe('freeSeats', () => {
  it('Plätze minus Zusagen, nie negativ', () => {
    expect(freeSeats([r('a', 'confirmed', false, 'x'), r('b', 'waitlist', false, 'x')], ed)).toBe(1);
    expect(freeSeats([r('a', 'confirmed', false, 'x'), r('b', 'confirmed', false, 'x'), r('c', 'confirmed', false, 'x')], ed)).toBe(0);
  });
});

describe('nextFromWaitlist', () => {
  it('erst Warteliste nach Regel, sonst offene Anmeldungen', () => {
    const regs = [
      r('dabei', 'confirmed', false, '2027-01-01T10:00:00Z'),
      r('offen', 'registered', false, '2027-01-02T10:00:00Z'),
      r('wl2', 'waitlist', false, '2027-01-05T10:00:00Z'),
      r('wl1', 'waitlist', true, '2027-01-10T10:00:00Z'),
    ];
    expect(nextFromWaitlist(regs, ed)?.id).toBe('wl1');
    expect(nextFromWaitlist(regs.filter((x) => x.status !== 'waitlist'), ed)?.id).toBe('offen');
  });
  it('kein freier Platz → null', () => {
    const regs = [r('a', 'confirmed', false, 'x'), r('b', 'confirmed', false, 'x'), r('c', 'waitlist', false, '2027-01-01T10:00:00Z')];
    expect(nextFromWaitlist(regs, ed)).toBeNull();
  });
});
```

- [ ] **Step 4: Run → FAIL**

Run: `npx vitest run src/lib/core/admission.test.ts`
Expected: FAIL, `./admission.ts` nicht auflösbar.

- [ ] **Step 5: Implementierung**

`src/lib/core/admission.ts`:
```ts
import type { EditionCore, RegCore } from './types.ts';

const berlin = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Kalendertag in Berliner Zeit, YYYY-MM-DD. */
export function berlinDate(iso: string): string {
  return berlin.format(new Date(iso));
}

export function hasPriority(r: RegCore, e: Pick<EditionCore, 'returning_deadline'>): boolean {
  return r.is_returning && e.returning_deadline !== null && berlinDate(r.registered_at) <= e.returning_deadline;
}

export function sortForAdmission<T extends RegCore>(regs: T[], e: Pick<EditionCore, 'returning_deadline'>): T[] {
  return regs
    .filter((r) => r.status !== 'cancelled')
    .sort((a, b) => {
      const pa = hasPriority(a, e) ? 0 : 1;
      const pb = hasPriority(b, e) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return Date.parse(a.registered_at) - Date.parse(b.registered_at);
    });
}

export function freeSeats(regs: RegCore[], e: Pick<EditionCore, 'capacity'>): number {
  return Math.max(0, e.capacity - regs.filter((r) => r.status === 'confirmed').length);
}

export function nextFromWaitlist<T extends RegCore>(
  regs: T[], e: Pick<EditionCore, 'capacity' | 'returning_deadline'>,
): T | null {
  if (freeSeats(regs, e) <= 0) return null;
  const sorted = sortForAdmission(regs, e);
  return sorted.find((r) => r.status === 'waitlist') ?? sorted.find((r) => r.status === 'registered') ?? null;
}
```

- [ ] **Step 6: Run → PASS, Check**

Run: `npx vitest run src/lib/core/admission.test.ts && npm run check`
Expected: `9 passed`, 0 Fehler.

- [ ] **Step 7: Commit**

```bash
git add tsconfig.json src/lib/core/types.ts src/lib/core/admission.ts src/lib/core/admission.test.ts
git commit -m "Core: Typen und Wartelisten-Regel (Stammgast-Frist in Berliner Zeit)"
```

---

### Task 2: Core – Geld, Fristen, Einladungen, Platzhalter, Datum/Uhrzeit

**Files:**
- Create: `src/lib/core/template.ts`, `src/lib/core/money.ts`, `src/lib/core/deadlines.ts`, `src/lib/core/invite.ts`
- Modify: `src/lib/core/dates.ts`
- Test: `src/lib/core/template.test.ts`, `src/lib/core/money.test.ts`, `src/lib/core/deadlines.test.ts`, `src/lib/core/invite.test.ts`, `src/lib/core/dates.test.ts`

**Interfaces:**
- Consumes: `berlinDate` (Task 1), `EditionCore`, `PriceCategory`.
- Produces:
  - `renderTemplate(tpl: string, vars: Record<string,string>): string` (unbekannte `{x}` bleiben stehen)
  - `amountFor(cat: PriceCategory, e): number`, `formatEuro(n: number): string`, `paymentReference(pattern: string, name: string, e: Pick<EditionCore,'starts_on'|'title'>): string` (Platzhalter `{jahr}`, `{name}`, `{titel}`)
  - `cancelFeeApplies(now: Date, e: Pick<EditionCore,'cancel_fee_after'>): boolean`
  - `type InviteCore = { disabled: boolean; max_uses: number|null; use_count: number; edition_active: boolean }`, `validateInvite(inv: InviteCore|null): { ok: true } | { ok: false; reason: 'missing'|'disabled'|'used_up'|'inactive' }`, `newInviteCode(): string` (12 Zeichen)
  - `formatDateTime(iso: string): string` → `"10.01.2027, 13:00"` (Berlin)

- [ ] **Step 1: Failing tests**

`src/lib/core/template.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { renderTemplate } from './template.ts';

describe('renderTemplate', () => {
  it('ersetzt bekannte Platzhalter, auch mehrfach', () => {
    expect(renderTemplate('Moin {name}, {name}!', { name: 'Mara' })).toBe('Moin Mara, Mara!');
  });
  it('lässt unbekannte stehen', () => {
    expect(renderTemplate('{name} {foo}', { name: 'A' })).toBe('A {foo}');
  });
});
```

`src/lib/core/money.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { amountFor, formatEuro, paymentReference } from './money.ts';

const e = { price_regular: 80, price_reduced: 60, starts_on: '2027-03-11', title: 'Lomitz 2027' };

describe('amountFor', () => {
  it('normal und ermäßigt', () => {
    expect(amountFor('regular', e)).toBe(80);
    expect(amountFor('reduced', e)).toBe(60);
  });
  it('ermäßigt ohne Ermäßigungspreis → normal', () => {
    expect(amountFor('reduced', { ...e, price_reduced: null })).toBe(80);
  });
});

describe('formatEuro', () => {
  it('ganze und krumme Beträge', () => {
    expect(formatEuro(80)).toBe('80 €');
    expect(formatEuro(62.5)).toBe('62,50 €');
  });
});

describe('paymentReference', () => {
  it('füllt Jahr, Name, Titel', () => {
    expect(paymentReference('Lomitz {jahr} {name}', 'Mara Muster', e)).toBe('Lomitz 2027 Mara Muster');
    expect(paymentReference('{titel} – {name}', 'Tobi', e)).toBe('Lomitz 2027 – Tobi');
  });
});
```

`src/lib/core/deadlines.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { cancelFeeApplies } from './deadlines.ts';

const e = { cancel_fee_after: '2027-03-01' };

describe('cancelFeeApplies', () => {
  it('am Stichtag noch nicht, ab dem Folgetag (Berliner Zeit) ja', () => {
    expect(cancelFeeApplies(new Date('2027-03-01T22:59:00Z'), e)).toBe(false);
    expect(cancelFeeApplies(new Date('2027-03-01T23:00:00Z'), e)).toBe(true);
  });
  it('kein Stichtag → nie', () => {
    expect(cancelFeeApplies(new Date('2030-01-01T00:00:00Z'), { cancel_fee_after: null })).toBe(false);
  });
});
```

`src/lib/core/invite.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { newInviteCode, validateInvite } from './invite.ts';

const ok = { disabled: false, max_uses: null, use_count: 0, edition_active: true };

describe('validateInvite', () => {
  it('gültig', () => expect(validateInvite(ok)).toEqual({ ok: true }));
  it('Gründe', () => {
    expect(validateInvite(null)).toEqual({ ok: false, reason: 'missing' });
    expect(validateInvite({ ...ok, disabled: true })).toEqual({ ok: false, reason: 'disabled' });
    expect(validateInvite({ ...ok, max_uses: 2, use_count: 2 })).toEqual({ ok: false, reason: 'used_up' });
    expect(validateInvite({ ...ok, edition_active: false })).toEqual({ ok: false, reason: 'inactive' });
  });
  it('noch ein Platz frei', () => expect(validateInvite({ ...ok, max_uses: 2, use_count: 1 })).toEqual({ ok: true }));
});

describe('newInviteCode', () => {
  it('12 Zeichen ohne verwechselbare Zeichen, zufällig', () => {
    const a = newInviteCode();
    expect(a).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{12}$/);
    expect(newInviteCode()).not.toBe(a);
  });
});
```

In `src/lib/core/dates.test.ts` anhängen:
```ts
import { formatDateTime } from './dates';

describe('formatDateTime', () => {
  it('Berliner Zeit, deutsch', () => {
    expect(formatDateTime('2027-01-10T12:00:00Z')).toBe('10.01.2027, 13:00');
    expect(formatDateTime('2027-07-10T12:00:00Z')).toBe('10.07.2027, 14:00');
  });
});
```

- [ ] **Step 2: Run → FAIL**

Run: `npm test`
Expected: FAIL in den vier neuen Dateien (Module fehlen) und `formatDateTime is not a function`.

- [ ] **Step 3: Implementierung**

`src/lib/core/template.ts`:
```ts
/** Ersetzt {schluessel} durch vars[schluessel]; Unbekanntes bleibt stehen. */
export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{([a-z_]+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}
```

`src/lib/core/money.ts`:
```ts
import type { EditionCore, PriceCategory } from './types.ts';
import { renderTemplate } from './template.ts';

export function amountFor(cat: PriceCategory, e: Pick<EditionCore, 'price_regular' | 'price_reduced'>): number {
  return cat === 'reduced' && e.price_reduced !== null ? Number(e.price_reduced) : Number(e.price_regular);
}

export function formatEuro(n: number): string {
  const whole = Number.isInteger(n);
  return new Intl.NumberFormat('de-DE', {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(n);
}

export function paymentReference(pattern: string, name: string, e: Pick<EditionCore, 'starts_on' | 'title'>): string {
  return renderTemplate(pattern, { jahr: e.starts_on.slice(0, 4), name, titel: e.title });
}
```

`src/lib/core/deadlines.ts`:
```ts
import type { EditionCore } from './types.ts';
import { berlinDate } from './admission.ts';

/** Spec: Absage NACH dem Stichtag ohne Ersatzperson → Kostenbeteiligung. */
export function cancelFeeApplies(now: Date, e: Pick<EditionCore, 'cancel_fee_after'>): boolean {
  return e.cancel_fee_after !== null && berlinDate(now.toISOString()) > e.cancel_fee_after;
}
```

`src/lib/core/invite.ts`:
```ts
export type InviteCore = { disabled: boolean; max_uses: number | null; use_count: number; edition_active: boolean };
export type InviteCheck = { ok: true } | { ok: false; reason: 'missing' | 'disabled' | 'used_up' | 'inactive' };

export function validateInvite(inv: InviteCore | null): InviteCheck {
  if (!inv) return { ok: false, reason: 'missing' };
  if (inv.disabled) return { ok: false, reason: 'disabled' };
  if (!inv.edition_active) return { ok: false, reason: 'inactive' };
  if (inv.max_uses !== null && inv.use_count >= inv.max_uses) return { ok: false, reason: 'used_up' };
  return { ok: true };
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newInviteCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
```

In `src/lib/core/dates.ts` anhängen:
```ts
const dateTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** "10.01.2027, 13:00" in Berliner Zeit. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}
```

- [ ] **Step 4: Run → PASS**

Run: `npm test && npm run check`
Expected: alle grün (16 aus M1 + 9 + 13 neue = `38 passed`), 0 Fehler.

- [ ] **Step 5: Commit**

```bash
git add src/lib/core
git commit -m "Core: Preise, Verwendungszweck, Absage-Stichtag, Einladungsprüfung, Platzhalter, Datum/Uhrzeit"
```

---

### Task 3: Core – Formularfragen und Mailtexte

**Files:**
- Create: `src/lib/core/form.ts`, `src/lib/core/mail.ts`
- Test: `src/lib/core/form.test.ts`, `src/lib/core/mail.test.ts`

**Interfaces:**
- Consumes: `FormConfig`, `CustomQuestion`, `EditionCore`, `MailKind`, `MailTemplate` (Task 1); `formatDateRange` (M1); `formatEuro`, `paymentReference` (Task 2); `renderTemplate` (Task 2).
- Produces:
  - `interface Question extends CustomQuestion { key: string }`
  - `buildQuestions(cfg: FormConfig, e: Pick<EditionCore,'price_reduced'|'reduced_label'>): Question[]` – feste Keys `cooking`, `children`, `reduced`, `notes`; eigene Fragen `custom_<id>`
  - `type Answers = Record<string, string | boolean>`
  - `validateAnswers(qs: Question[], raw: Record<string, unknown>): { answers: Answers; errors: Record<string,string> }`
  - `priceCategoryFrom(a: Answers): PriceCategory`
  - `DEFAULT_MAILS: Record<MailKind, MailTemplate>`
  - `mailVars(e, o: { name: string; amount?: number; loginLink?: string; portalLink: string }): Record<string,string>`
  - `buildMail(kind: MailKind, custom: EditionCore['mail_templates'], vars): { subject: string; text: string }`

- [ ] **Step 1: Failing tests**

`src/lib/core/form.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildQuestions, priceCategoryFrom, validateAnswers } from './form.ts';
import type { FormConfig } from './types.ts';

const cfg: FormConfig = {
  fixed: { cooking: true, children: true, reduced: true, notes: true },
  custom: [{ id: 'bahn', label: 'Kommst du mit der Bahn?', type: 'bool' }],
};
const e = { price_reduced: 60, reduced_label: 'Studierende' };

describe('buildQuestions', () => {
  it('feste Fragen in fester Reihenfolge, dann eigene', () => {
    expect(buildQuestions(cfg, e).map((q) => q.key)).toEqual(['cooking', 'children', 'reduced', 'notes', 'custom_bahn']);
  });
  it('Ermäßigung nur mit Ermäßigungspreis, Label aus der Ausgabe', () => {
    expect(buildQuestions(cfg, e).find((q) => q.key === 'reduced')?.label).toContain('Studierende');
    expect(buildQuestions(cfg, { price_reduced: null, reduced_label: '' }).some((q) => q.key === 'reduced')).toBe(false);
  });
  it('abgeschaltete feste Fragen fehlen', () => {
    const off = { ...cfg, fixed: { cooking: false, children: true, reduced: false, notes: false } };
    expect(buildQuestions(off, e).map((q) => q.key)).toEqual(['children', 'custom_bahn']);
  });
});

describe('validateAnswers', () => {
  const qs = buildQuestions(cfg, e);
  it('Pflichtfeld fehlt', () => {
    expect(validateAnswers(qs, {}).errors).toEqual({ children: 'Bitte auswählen' });
  });
  it('säubert Typen, verwirft Unbekanntes und ungültige Auswahl', () => {
    const { answers, errors } = validateAnswers(qs, {
      cooking: 'ja', children: '2', notes: '  Laktose  ', hack: 'x', custom_bahn: true,
    });
    expect(errors).toEqual({});
    expect(answers).toEqual({ cooking: true, children: '2', notes: 'Laktose', custom_bahn: true });
    expect(validateAnswers(qs, { children: '7' }).errors.children).toBe('Bitte auswählen');
  });
  it('Text wird auf 1000 Zeichen gekürzt', () => {
    expect((validateAnswers(qs, { children: 'keins', notes: 'x'.repeat(2000) }).answers.notes as string).length).toBe(1000);
  });
});

describe('priceCategoryFrom', () => {
  it('reduced nur bei true', () => {
    expect(priceCategoryFrom({ reduced: true })).toBe('reduced');
    expect(priceCategoryFrom({ reduced: false })).toBe('regular');
    expect(priceCategoryFrom({})).toBe('regular');
  });
});
```

`src/lib/core/mail.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildMail, DEFAULT_MAILS, mailVars } from './mail.ts';

const e = {
  title: 'Lomitz 2027', starts_on: '2027-03-11', ends_on: '2027-03-14', bank_recipient: 'Lomitz-Orga',
  bank_iban: 'DE00 1234', payment_reference_pattern: 'Lomitz {jahr} {name}', price_regular: 80,
};

describe('mailVars', () => {
  it('füllt alles Nötige', () => {
    const v = mailVars(e, { name: 'Mara', amount: 80, portalLink: 'https://x/' });
    expect(v).toMatchObject({
      name: 'Mara', titel: 'Lomitz 2027', zeitraum: '11.–14. März 2027', betrag: '80 €',
      empfaenger: 'Lomitz-Orga', iban: 'DE00 1234', verwendungszweck: 'Lomitz 2027 Mara', portal_link: 'https://x/', login_link: 'https://x/',
    });
  });
});

describe('buildMail', () => {
  const vars = mailVars(e, { name: 'Mara', amount: 80, portalLink: 'https://x/' });
  it('Standardtext mit ersetzten Platzhaltern', () => {
    const m = buildMail('confirmed', null, vars);
    expect(m.subject).toBe('Du bist dabei – Lomitz 2027');
    expect(m.text).toContain('DE00 1234');
    expect(m.text).toContain('Lomitz 2027 Mara');
    expect(m.text).not.toMatch(/\{[a-z_]+\}/);
  });
  it('eigene Vorlage der Ausgabe gewinnt', () => {
    const m = buildMail('waitlist', { waitlist: { subject: 'WL {name}', body: 'Hallo {name}' } }, vars);
    expect(m).toEqual({ subject: 'WL Mara', text: 'Hallo Mara' });
  });
  it('alle Standardvorlagen nutzen nur bekannte Platzhalter', () => {
    for (const k of Object.keys(DEFAULT_MAILS) as (keyof typeof DEFAULT_MAILS)[]) {
      const m = buildMail(k, null, vars);
      expect(m.subject + m.text).not.toMatch(/\{[a-z_]+\}/);
    }
  });
});
```

- [ ] **Step 2: Run → FAIL**

Run: `npx vitest run src/lib/core/form.test.ts src/lib/core/mail.test.ts`
Expected: FAIL, Module fehlen.

- [ ] **Step 3: Implementierung form.ts**

`src/lib/core/form.ts`:
```ts
import type { CustomQuestion, EditionCore, FormConfig, PriceCategory } from './types.ts';

export interface Question extends CustomQuestion { key: string }
export type Answers = Record<string, string | boolean>;

export function buildQuestions(cfg: FormConfig, e: Pick<EditionCore, 'price_reduced' | 'reduced_label'>): Question[] {
  const qs: Question[] = [];
  const f = cfg.fixed;
  if (f.cooking) qs.push({ key: 'cooking', id: 'cooking', label: 'Ich helfe beim Kochen mit', type: 'bool' });
  if (f.children) qs.push({
    key: 'children', id: 'children', label: 'Kinder, die mitkommen', type: 'choice',
    options: ['keins', '1', '2', '3', 'Sonstiges'], required: true,
  });
  if (f.reduced && e.price_reduced !== null) qs.push({
    key: 'reduced', id: 'reduced', label: `Ermäßigter Beitrag (${e.reduced_label || 'ermäßigt'})`, type: 'bool',
  });
  if (f.notes) qs.push({ key: 'notes', id: 'notes', label: 'Anmerkungen (z. B. Unverträglichkeiten)', type: 'text' });
  for (const c of cfg.custom) qs.push({ ...c, key: `custom_${c.id}` });
  return qs;
}

export function validateAnswers(qs: Question[], raw: Record<string, unknown>): { answers: Answers; errors: Record<string, string> } {
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  for (const q of qs) {
    const v = raw[q.key];
    if (q.type === 'bool') {
      answers[q.key] = v === true || v === 'true' || v === 'ja';
    } else if (q.type === 'choice') {
      if (typeof v === 'string' && (q.options ?? []).includes(v)) answers[q.key] = v;
      else if (q.required) errors[q.key] = 'Bitte auswählen';
    } else {
      const s = typeof v === 'string' ? v.trim().slice(0, 1000) : '';
      if (s) answers[q.key] = s;
      else if (q.required) errors[q.key] = 'Bitte ausfüllen';
    }
  }
  return { answers, errors };
}

export function priceCategoryFrom(a: Answers): PriceCategory {
  return a.reduced === true ? 'reduced' : 'regular';
}
```

- [ ] **Step 4: Implementierung mail.ts**

`src/lib/core/mail.ts`:
```ts
import type { EditionCore, MailKind, MailTemplate } from './types.ts';
import { formatDateRange } from './dates.ts';
import { formatEuro, paymentReference } from './money.ts';
import { renderTemplate } from './template.ts';

const GRUSS = '\n\nBis bald!\nDie Lomitz-Orga';

export const DEFAULT_MAILS: Record<MailKind, MailTemplate> = {
  registered: {
    subject: 'Anmeldung eingegangen – {titel}',
    body:
      'Moin {name},\n\ndanke für deine Anmeldung zu {titel} ({zeitraum}).\n' +
      'Die Orga meldet sich, sobald feststeht, ob du dabei bist oder auf der Warteliste stehst.\n\n' +
      'Hier kommst du in dein Lomitz-Portal (der Link gilt eine Stunde, danach auf der Seite einfach einen neuen anfordern):\n' +
      '{login_link}' + GRUSS,
  },
  confirmed: {
    subject: 'Du bist dabei – {titel}',
    body:
      'Moin {name},\n\ndu bist dabei bei {titel} ({zeitraum})!\n\n' +
      'Bitte überweise {betrag} an:\n{empfaenger}\nIBAN: {iban}\nVerwendungszweck: {verwendungszweck}\n\n' +
      'Alles Weitere findest du im Portal: {portal_link}' + GRUSS,
  },
  waitlist: {
    subject: 'Warteliste – {titel}',
    body:
      'Moin {name},\n\nfür {titel} ({zeitraum}) sind gerade alle Plätze vergeben – du stehst auf der Warteliste.\n' +
      'Sobald ein Platz frei wird, rückst du nach und bekommst eine Mail.\n\n' +
      'Portal: {portal_link}' + GRUSS,
  },
};

type MailEdition = Pick<EditionCore, 'title' | 'starts_on' | 'ends_on' | 'bank_recipient' | 'bank_iban' | 'payment_reference_pattern' | 'price_regular'>;

export function mailVars(
  e: MailEdition, o: { name: string; amount?: number; loginLink?: string; portalLink: string },
): Record<string, string> {
  return {
    name: o.name,
    titel: e.title,
    zeitraum: formatDateRange(e.starts_on, e.ends_on),
    betrag: formatEuro(o.amount ?? Number(e.price_regular)),
    empfaenger: e.bank_recipient,
    iban: e.bank_iban,
    verwendungszweck: paymentReference(e.payment_reference_pattern, o.name, e),
    login_link: o.loginLink ?? o.portalLink,
    portal_link: o.portalLink,
  };
}

export function buildMail(
  kind: MailKind, custom: EditionCore['mail_templates'], vars: Record<string, string>,
): { subject: string; text: string } {
  const t = custom?.[kind] ?? DEFAULT_MAILS[kind];
  return { subject: renderTemplate(t.subject, vars), text: renderTemplate(t.body, vars) };
}
```

- [ ] **Step 5: Run → PASS**

Run: `npm test && npm run check`
Expected: alle grün, 0 Fehler.

- [ ] **Step 6: Commit**

```bash
git add src/lib/core
git commit -m "Core: Formularfragen (fest + eigene) mit Prüfung, Mailvorlagen mit Platzhaltern"
```

---

### Task 4: Datenbank – atomare Anmeldung

**Files:**
- Create: `supabase/migrations/20261207000005_register.sql`
- Modify: `tests/rls/rls.test.ts`

**Interfaces:**
- Produces: `public.register_participant(p_code text, p_profile uuid, p_answers jsonb, p_price_category text, p_amount numeric) returns jsonb` → `{registration_id, edition_id}`; wirft `invite_invalid` bzw. `already_registered`. Nur `service_role` darf ausführen.

- [ ] **Step 1: Migration**

`supabase/migrations/20261207000005_register.sql`:
```sql
-- Anmeldung in EINER Transaktion: Link sperren, prüfen, Anmeldung anlegen, Zähler hoch.
-- Zeilensperre (for update) verhindert, dass ein knapper Link doppelt vergeben wird.
create function public.register_participant(
  p_code text, p_profile uuid, p_answers jsonb, p_price_category text, p_amount numeric
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
  ed_id uuid;
  reg_id uuid;
begin
  select * into inv from public.invites where code = p_code for update;
  if not found or inv.disabled or (inv.max_uses is not null and inv.use_count >= inv.max_uses) then
    raise exception 'invite_invalid';
  end if;
  select id into ed_id from public.editions where id = inv.edition_id and is_active;
  if ed_id is null then
    raise exception 'invite_invalid';
  end if;
  if exists (select 1 from public.registrations where edition_id = ed_id and profile_id = p_profile) then
    raise exception 'already_registered';
  end if;

  insert into public.registrations (edition_id, profile_id, invite_id, is_returning, price_category, amount, answers)
  values (ed_id, p_profile, inv.id, inv.kind = 'returning', p_price_category, p_amount, coalesce(p_answers, '{}'::jsonb))
  returning id into reg_id;

  update public.invites set use_count = use_count + 1 where id = inv.id;
  return jsonb_build_object('registration_id', reg_id, 'edition_id', ed_id);
end $$;

revoke all on function public.register_participant(text, uuid, jsonb, text, numeric) from public, anon, authenticated;
grant execute on function public.register_participant(text, uuid, jsonb, text, numeric) to service_role;
```

- [ ] **Step 2: RLS-Test ergänzen (vor `describe('Sichten und Absage'`)**

In `tests/rls/rls.test.ts`:
```ts
describe('Anmelde-Funktion', () => {
  it('ist für angemeldete Nutzer gesperrt', async () => {
    const { error } = await users.admin.client.rpc('register_participant', {
      p_code: 'x'.repeat(12), p_profile: users.admin.id, p_answers: {}, p_price_category: 'regular', p_amount: 80,
    });
    expect(error).not.toBeNull();
  });
});
```

- [ ] **Step 3: Einspielen + testen**

Run: `npx supabase db push --remote --yes && npm run test:rls`
Expected: `Applying migration 20261207000005_register.sql`, `19 passed`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations tests/rls
git commit -m "DB: atomare Anmeldung (register_participant), nur für Server-Funktionen"
```

---

### Task 5: Edge Function `register` + gemeinsame Bausteine

**Files:**
- Create: `supabase/functions/_shared/http.ts`, `supabase/functions/_shared/clients.ts`, `supabase/functions/_shared/send.ts`, `supabase/functions/register/index.ts`, `tests/functions/functions.test.ts`
- Modify: `vitest.rls.config.ts` (include), `package.json` (Skripte, devDependency `supabase`)

**Interfaces:**
- Consumes: Core aus Task 1–3, `register_participant` (Task 4).
- Produces:
  - `POST /functions/v1/register` Body `{action:'info', code}` → `{status:'ok', edition:{title,starts_on,ends_on,location,price_regular,price_reduced,reduced_label}, questions: Question[]}` | `{status:'invalid'}`
  - Body `{action:'submit', code, name, email, answers}` → `{status:'ok', mail}` | `{status:'errors', errors}` | `{status:'already'}` | `{status:'invalid'}`
  - `_shared/http.ts`: `json(body, status?)`, `serve(fn)`; `_shared/clients.ts`: `service`, `caller(req)`, `SITE_URL`; `_shared/send.ts`: `sendAndLog(o): Promise<'sent'|'failed'|'skipped'>`
  - npm-Skripte `deploy:functions`, `test:rls` (jetzt inkl. `tests/functions`)

- [ ] **Step 1: Supabase-CLI als devDependency + Skripte**

Run: `npm install -D supabase`

In `package.json` → `scripts` ergänzen:
```json
"deploy:functions": "supabase functions deploy register set-status delete-account --no-verify-jwt --use-api --yes"
```

`vitest.rls.config.ts`: `include` ändern auf:
```ts
    include: ['tests/rls/**/*.test.ts', 'tests/functions/**/*.test.ts'],
```

- [ ] **Step 2: Gemeinsame Bausteine**

`supabase/functions/_shared/http.ts`:
```ts
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
}

export function serve(fn: (req: Request) => Promise<Response>): void {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      return await fn(req);
    } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  });
}
```

`supabase/functions/_shared/clients.ts`:
```ts
import { createClient } from 'npm:@supabase/supabase-js@2';

function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  return keys.default ?? Object.values(keys)[0];
}

export const service = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://pluviodev.github.io/lomitz/';

export type Caller = { id: string; role: 'participant' | 'helper' | 'admin'; name: string; email: string };

/** Eingeloggte Person aus dem Authorization-Header, sonst null. */
export async function caller(req: Request): Promise<Caller | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await service.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await service.from('profiles').select('role, name, email').eq('id', data.user.id).maybeSingle();
  return p ? { id: data.user.id, role: p.role, name: p.name, email: p.email } : null;
}
```

`supabase/functions/_shared/send.ts`:
```ts
import nodemailer from 'npm:nodemailer@6';
import { service } from './clients.ts';

const user = Deno.env.get('SMTP_USER');
const pass = Deno.env.get('SMTP_PASS');
// Port 587 ist in Supabase Edge Functions gesperrt → 465 mit TLS.
const transport = user && pass
  ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } })
  : null;

export type SendResult = 'sent' | 'failed' | 'skipped';

export async function sendAndLog(o: {
  editionId: string; kind: string; toProfileId: string; to: string; subject: string; text: string;
}): Promise<SendResult> {
  let result: SendResult = 'sent';
  let error: string | null = null;
  if (o.to.toLowerCase().endsWith('@example.com')) {
    result = 'skipped';
    error = 'Testadresse, nicht verschickt';
  } else if (!transport) {
    result = 'failed';
    error = 'SMTP nicht eingerichtet';
  } else {
    try {
      await transport.sendMail({ from: `"Lomitz-Orga" <${user}>`, to: o.to, subject: o.subject, text: o.text });
    } catch (e) {
      result = 'failed';
      error = String((e as Error)?.message ?? e).slice(0, 500);
    }
  }
  await service.from('mail_log').insert({
    edition_id: o.editionId, kind: o.kind, to_profile_id: o.toProfileId, subject: o.subject, error,
  });
  return result;
}
```

- [ ] **Step 3: `register`**

`supabase/functions/register/index.ts`:
```ts
import { json, serve } from '../_shared/http.ts';
import { service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog } from '../_shared/send.ts';
import { validateInvite } from '../../../src/lib/core/invite.ts';
import { buildQuestions, priceCategoryFrom, validateAnswers } from '../../../src/lib/core/form.ts';
import { amountFor } from '../../../src/lib/core/money.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore } from '../../../src/lib/core/types.ts';

type Edition = EditionCore & { id: string; is_active: boolean };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function load(code: unknown) {
  if (typeof code !== 'string' || code.length < 10 || code.length > 64) return null;
  const { data: inv } = await service.from('invites')
    .select('id, disabled, max_uses, use_count, kind, edition_id').eq('code', code).maybeSingle();
  if (!inv) return null;
  const { data: ed } = await service.from('editions').select('*').eq('id', inv.edition_id).maybeSingle();
  return { inv, ed: ed as Edition | null };
}

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const found = await load(body.code);
  const check = validateInvite(found ? { ...found.inv, edition_active: !!found.ed?.is_active } : null);
  if (!check.ok || !found?.ed) return json({ status: 'invalid' });
  const ed = found.ed;
  const questions = buildQuestions(ed.form_config, ed);

  if (body.action === 'info') {
    return json({
      status: 'ok',
      edition: {
        title: ed.title, starts_on: ed.starts_on, ends_on: ed.ends_on, location: ed.location,
        price_regular: ed.price_regular, price_reduced: ed.price_reduced, reduced_label: ed.reduced_label,
      },
      questions,
    });
  }

  const name = String(body.name ?? '').trim().slice(0, 80);
  const email = String(body.email ?? '').trim().toLowerCase();
  const { answers, errors } = validateAnswers(questions, (body.answers ?? {}) as Record<string, unknown>);
  if (!name) errors.name = 'Bitte gib deinen Namen an';
  if (!EMAIL_RE.test(email)) errors.email = 'Bitte gib eine gültige Mail-Adresse an';
  if (Object.keys(errors).length) return json({ status: 'errors', errors });

  let { data: prof } = await service.from('profiles').select('id, name').eq('email', email).maybeSingle();
  let created = false;
  if (!prof) {
    const { data, error } = await service.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name } });
    if (error) throw error;
    created = true;
    prof = { id: data.user!.id, name };
  }

  const category = priceCategoryFrom(answers);
  const { error: rpcErr } = await service.rpc('register_participant', {
    p_code: body.code, p_profile: prof.id, p_answers: answers,
    p_price_category: category, p_amount: amountFor(category, ed),
  });
  if (rpcErr) {
    if (created) await service.auth.admin.deleteUser(prof.id);
    if (rpcErr.message.includes('already_registered')) return json({ status: 'already' });
    if (rpcErr.message.includes('invite_invalid')) return json({ status: 'invalid' });
    throw rpcErr;
  }

  const { data: link, error: linkErr } = await service.auth.admin.generateLink({ type: 'magiclink', email });
  const loginLink = linkErr || !link?.properties?.hashed_token
    ? SITE_URL
    : `${SITE_URL}?token_hash=${link.properties.hashed_token}&type=magiclink`;
  const mail = buildMail('registered', ed.mail_templates, mailVars(ed, { name: prof.name || name, loginLink, portalLink: SITE_URL }));
  const sent = await sendAndLog({
    editionId: ed.id, kind: 'registered', toProfileId: prof.id, to: email, subject: mail.subject, text: mail.text,
  });
  return json({ status: 'ok', mail: sent });
});
```

- [ ] **Step 4: Secret SITE_URL setzen und deployen**

Run:
```bash
npx supabase secrets set SITE_URL=https://pluviodev.github.io/lomitz/ --yes
npx supabase functions deploy register --no-verify-jwt --use-api --yes
curl -s -X POST https://pfoyyhgxpkjibhuoexiu.supabase.co/functions/v1/register -H 'content-type: application/json' -d '{"action":"info","code":"gibtsnichtgibtsnicht"}'
```
Expected: `Deployed Functions`, dann `{"status":"invalid"}`.

- [ ] **Step 5: Integrationstest schreiben**

`tests/functions/functions.test.ts`:
```ts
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
```

- [ ] **Step 6: Run**

Run: `npm run test:rls`
Expected: `25 passed` (19 RLS + 6 register).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json vitest.rls.config.ts supabase/functions tests/functions
git commit -m "Edge Function register: Einladung prüfen, Account + Anmeldung, Login-Link-Mail"
```

---

### Task 6: Edge Functions `set-status` und `delete-account`

**Files:**
- Create: `supabase/functions/set-status/index.ts`, `supabase/functions/delete-account/index.ts`
- Modify: `tests/functions/functions.test.ts`

**Interfaces:**
- Consumes: `_shared/*` (Task 5), `freeSeats`, `nextFromWaitlist`, `buildMail`, `mailVars`.
- Produces:
  - `POST set-status` (nur Admin) Body `{registration_id, status: 'registered'|'confirmed'|'waitlist'}` → `{ok:true, mail:'sent'|'failed'|'skipped'|'none', free:number, suggestion:string|null}`; 403 sonst.
  - `POST delete-account` (eingeloggt) → `{ok:true}`; 401 ohne Login.

- [ ] **Step 1: set-status**

`supabase/functions/set-status/index.ts`:
```ts
import { json, serve } from '../_shared/http.ts';
import { caller, service, SITE_URL } from '../_shared/clients.ts';
import { sendAndLog, type SendResult } from '../_shared/send.ts';
import { freeSeats, nextFromWaitlist } from '../../../src/lib/core/admission.ts';
import { buildMail, mailVars } from '../../../src/lib/core/mail.ts';
import type { EditionCore, RegCore } from '../../../src/lib/core/types.ts';

const ALLOWED = ['registered', 'confirmed', 'waitlist'] as const;
type Target = typeof ALLOWED[number];

serve(async (req) => {
  const me = await caller(req);
  if (!me || me.role !== 'admin') return json({ error: 'forbidden' }, 403);
  const { registration_id, status } = await req.json().catch(() => ({}));
  if (!ALLOWED.includes(status)) return json({ error: 'bad_status' }, 400);

  const { data: reg } = await service.from('registrations')
    .select('id, status, edition_id, profile_id, amount, profiles(name, email)').eq('id', registration_id).maybeSingle();
  if (!reg) return json({ error: 'not_found' }, 404);
  const { data: ed } = await service.from('editions').select('*').eq('id', reg.edition_id).single();
  const edition = ed as EditionCore & { id: string };

  let mail: SendResult | 'none' = 'none';
  if (reg.status !== status) {
    const { error } = await service.from('registrations').update({ status, cancelled_at: null }).eq('id', reg.id);
    if (error) throw error;
    if (status === 'confirmed' || status === 'waitlist') {
      const p = reg.profiles as unknown as { name: string; email: string };
      const m = buildMail(status as Exclude<Target, 'registered'>, edition.mail_templates,
        mailVars(edition, { name: p.name, amount: Number(reg.amount ?? edition.price_regular), portalLink: SITE_URL }));
      mail = await sendAndLog({
        editionId: edition.id, kind: status, toProfileId: reg.profile_id, to: p.email, subject: m.subject, text: m.text,
      });
    }
  }

  const { data: all } = await service.from('registrations')
    .select('id, status, is_returning, registered_at').eq('edition_id', reg.edition_id);
  const regs = (all ?? []) as RegCore[];
  return json({ ok: true, mail, free: freeSeats(regs, edition), suggestion: nextFromWaitlist(regs, edition)?.id ?? null });
});
```

- [ ] **Step 2: delete-account**

`supabase/functions/delete-account/index.ts`:
```ts
import { json, serve } from '../_shared/http.ts';
import { caller, service } from '../_shared/clients.ts';

// Löscht den eigenen Account; Profil, Anmeldungen und Spiele fallen per Fremdschlüssel mit weg.
serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const { error } = await service.auth.admin.deleteUser(me.id);
  if (error) throw error;
  return json({ ok: true });
});
```

- [ ] **Step 3: Tests ergänzen**

In `tests/functions/functions.test.ts` am Ende:
```ts
describe('set-status', () => {
  it('Teilnehmer darf nicht', async () => {
    const token = await login(mail('a'), 'participant');
    const { data: reg } = await service.from('registrations').select('id').eq('profile_id', (await profileId(mail('a')))!).single();
    const r = await fn('set-status', { registration_id: reg!.id, status: 'confirmed' }, token);
    expect(r.status).toBe(403);
  });
  it('Admin sagt zu → Status, Mail protokolliert (Testadresse), freie Plätze', async () => {
    const token = await login(mail('admin'), 'admin');
    const { data: reg } = await service.from('registrations').select('id').eq('profile_id', (await profileId(mail('a')))!).single();
    const r = await fn('set-status', { registration_id: reg!.id, status: 'confirmed' }, token);
    expect(r.body).toMatchObject({ ok: true, mail: 'skipped' });
    expect(typeof r.body.free).toBe('number');
    const { data: after } = await service.from('registrations').select('status').eq('id', reg!.id).single();
    expect(after!.status).toBe('confirmed');
    const { data: log } = await service.from('mail_log').select('kind, error').eq('to_profile_id', (await profileId(mail('a')))!);
    expect(log!.map((l) => l.kind).sort()).toEqual(['confirmed', 'registered']);
  });
  it('ungültiger Status → 400', async () => {
    const token = await login(mail('admin'), 'admin');
    const r = await fn('set-status', { registration_id: 'x', status: 'cancelled' }, token);
    expect(r.status).toBe(400);
  });
});

describe('delete-account', () => {
  it('ohne Login → 401', async () => {
    expect((await fn('delete-account', {})).status).toBe(401);
  });
  it('löscht eigenen Account samt Anmeldung', async () => {
    const id = (await profileId(mail('a')))!;
    const token = await login(mail('a'), 'participant');
    await service.from('mail_log').delete().eq('to_profile_id', id);
    expect((await fn('delete-account', {}, token)).body).toEqual({ ok: true });
    expect(await profileId(mail('a'))).toBeNull();
    const { data } = await service.from('registrations').select('id').eq('profile_id', id);
    expect(data).toEqual([]);
  });
});
```

- [ ] **Step 4: Deploy + Run**

Run: `npm run deploy:functions && npm run test:rls`
Expected: drei Functions deployt, `30 passed`.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions tests/functions
git commit -m "Edge Functions set-status (Admin, Mail, Nachrücker-Vorschlag) und delete-account"
```

---

### Task 7: Frontend-Grundlagen – Routen, Profil, Daten, Navigation, Seitenstil

**Files:**
- Modify: `src/lib/router.ts`, `src/lib/router.test.ts`, `src/lib/session.svelte.ts`, `src/components/Nav.svelte`, `src/styles/base.css`, `src/App.svelte`, `src/pages/Home.svelte` (Profil aus Session)
- Create: `src/lib/data.ts`

**Interfaces:**
- Consumes: Core-Typen.
- Produces:
  - `Route` zusätzlich `{name:'invite'; code}` (`#/einladung/<code>`), `{name:'details'}` (`#/angaben`), `{name:'admin-invites'}` (`#/admin/einladungen`), `{name:'admin-admission'}` (`#/admin/zusagen`)
  - `auth.profile: Profile | null` mit `type Profile = { id; name; email; role: 'participant'|'helper'|'admin' }`, `refreshProfile(): Promise<void>`
  - `data.ts`: `type Edition = EditionCore & { id: string; is_active: boolean; info_md: string }`, `type Registration = RegCore & { edition_id; profile_id; price_category; amount: number|null; paid; paid_at; answers: Answers; cancelled_at }`, `activeEdition(): Promise<Edition>`, `myRegistration(editionId: string): Promise<Registration|null>`, `callFunction<T>(name: string, body: object): Promise<T>`
  - `Nav` Props `{ active: string }` (Name und Rolle aus `auth.profile`)
  - CSS-Klassen `.page`, `.page h1`, `.notice`, `.err`, `.tag`, `.row`

- [ ] **Step 1: Failing Router-Tests**

In `src/lib/router.test.ts` innerhalb `describe('parseRoute'` ergänzen:
```ts
  it('Einladung mit Code', () => {
    expect(parseRoute('#/einladung/abc123def456')).toEqual({ name: 'invite', code: 'abc123def456' });
  });
  it('Unterseiten', () => {
    expect(parseRoute('#/angaben')).toEqual({ name: 'details' });
    expect(parseRoute('#/admin/einladungen')).toEqual({ name: 'admin-invites' });
    expect(parseRoute('#/admin/zusagen/')).toEqual({ name: 'admin-admission' });
  });
  it('Einladung ohne Code → notfound', () => {
    expect(parseRoute('#/einladung/')).toEqual({ name: 'notfound', path: '/einladung' });
  });
```

- [ ] **Step 2: Run → FAIL**

Run: `npx vitest run src/lib/router.test.ts`
Expected: 3 neue Tests FAIL.

- [ ] **Step 3: Router**

`src/lib/router.ts`:
```ts
export type Route =
  | { name: 'home' }
  | { name: 'invite'; code: string }
  | { name: 'details' }
  | { name: 'admin-invites' }
  | { name: 'admin-admission' }
  | { name: 'notfound'; path: string };

const FIXED: Record<string, Route> = {
  '/angaben': { name: 'details' },
  '/admin/einladungen': { name: 'admin-invites' },
  '/admin/zusagen': { name: 'admin-admission' },
};

export function parseRoute(hash: string): Route {
  let path = hash.replace(/^#/, '');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '' || path === '/') return { name: 'home' };
  const inv = path.match(/^\/einladung\/([A-Za-z0-9]{6,64})$/);
  if (inv) return { name: 'invite', code: inv[1] };
  return FIXED[path] ?? { name: 'notfound', path };
}
```

- [ ] **Step 4: Run → PASS**

Run: `npx vitest run src/lib/router.test.ts`
Expected: `6 passed`.

- [ ] **Step 5: Session mit Profil**

`src/lib/session.svelte.ts` komplett:
```ts
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { readHashSession, readTokenHash } from './auth';

export type Profile = { id: string; name: string; email: string; role: 'participant' | 'helper' | 'admin' };

const LINK_ERROR = 'Der Login-Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.';

export const auth = $state<{ ready: boolean; session: Session | null; profile: Profile | null; linkError: string | null }>({
  ready: false,
  session: null,
  profile: null,
  linkError: null,
});

async function loadProfile(userId: string): Promise<void> {
  const { data } = await supabase.from('profiles').select('id, name, email, role').eq('id', userId).maybeSingle();
  auth.profile = (data as Profile | null) ?? null;
}

export async function refreshProfile(): Promise<void> {
  if (auth.session) await loadProfile(auth.session.user.id);
}

export async function initAuth(): Promise<void> {
  const th = readTokenHash(location.search);
  if (th) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: th.tokenHash, type: th.type });
    if (error) auth.linkError = LINK_ERROR;
    history.replaceState(null, '', location.pathname + '#/');
  }
  const hs = readHashSession(location.hash);
  if (hs) {
    if (hs.kind === 'session') {
      const { error } = await supabase.auth.setSession({ access_token: hs.accessToken, refresh_token: hs.refreshToken });
      if (error) auth.linkError = LINK_ERROR;
    } else {
      auth.linkError = LINK_ERROR;
    }
    history.replaceState(null, '', location.pathname + '#/');
  }
  const { data } = await supabase.auth.getSession();
  auth.session = data.session;
  if (data.session) await loadProfile(data.session.user.id);
  supabase.auth.onAuthStateChange((_event, session) => {
    auth.session = session;
    if (!session) auth.profile = null;
    // nicht im Callback awaiten (supabase-js-Hinweis) → entkoppeln
    else if (session.user.id !== auth.profile?.id) setTimeout(() => loadProfile(session.user.id), 0);
  });
  auth.ready = true;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  location.hash = '#/';
}
```

- [ ] **Step 6: data.ts**

`src/lib/data.ts`:
```ts
import { supabase } from './supabase';
import type { EditionCore, PriceCategory, RegCore } from './core/types.ts';
import type { Answers } from './core/form.ts';

export type Edition = EditionCore & { id: string; is_active: boolean; info_md: string };
export type Registration = RegCore & {
  edition_id: string;
  profile_id: string;
  price_category: PriceCategory;
  amount: number | null;
  paid: boolean;
  paid_at: string | null;
  answers: Answers;
  cancelled_at: string | null;
};

export async function activeEdition(): Promise<Edition> {
  const { data, error } = await supabase.from('editions').select('*').eq('is_active', true).single();
  if (error) throw error;
  return data as Edition;
}

export async function myRegistration(editionId: string): Promise<Registration | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data, error } = await supabase.from('registrations').select('*')
    .eq('edition_id', editionId).eq('profile_id', u.user.id).maybeSingle();
  if (error) throw error;
  return data as Registration | null;
}

/** Ruft eine Edge Function; JSON-Antworten mit Fehlerstatus (z. B. 403) werden trotzdem zurückgegeben. */
export async function callFunction<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { return (await ctx.json()) as T; } catch { /* kein JSON → unten werfen */ }
    }
    throw error;
  }
  return data as T;
}
```

- [ ] **Step 7: Nav mit Rollen**

`src/components/Nav.svelte` komplett:
```svelte
<script lang="ts">
  import { auth, signOut } from '../lib/session.svelte';
  import Logo from './Logo.svelte';
  let { active }: { active: string } = $props();

  const items = $derived([
    { id: 'home', href: '#/', label: 'Mein Lomitz' },
    { id: 'details', href: '#/angaben', label: 'Meine Angaben' },
    ...(auth.profile?.role === 'admin'
      ? [
          { id: 'admin-admission', href: '#/admin/zusagen', label: 'Zusagen' },
          { id: 'admin-invites', href: '#/admin/einladungen', label: 'Einladungen' },
        ]
      : []),
  ]);
  const name = $derived(auth.profile?.name ?? '');
</script>

<nav>
  <a class="brand" href="#/"><Logo /><small>Spielewochenende</small></a>
  <div class="items">
    {#each items as it}
      <a class:on={active === it.id} href={it.href}>{it.label}</a>
    {/each}
  </div>
  <span class="me">
    <i aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</i>
    <span class="nm">{name}</span>
    <button onclick={signOut}>Abmelden</button>
  </span>
</nav>

<style>
  nav { background: var(--ink); color: #fff; display: flex; align-items: center; gap: 12px 18px; padding: 12px; font-weight: 800; font-size: 13px; letter-spacing: .02em; text-transform: uppercase; flex-wrap: wrap; }
  a { text-decoration: none; }
  .brand { font-size: 19px; color: var(--lime); --logo-pip: var(--ink); line-height: .9; margin-right: 6px; }
  .brand small { display: block; color: #fff; font-size: 11px; font-weight: 600; opacity: .75; letter-spacing: .04em; text-transform: uppercase; }
  .items { display: flex; gap: 14px; overflow-x: auto; order: 3; width: 100%; padding-bottom: 2px; }
  .items a { white-space: nowrap; }
  .on { box-shadow: inset 0 -3px 0 var(--lime); padding-bottom: 4px; }
  .me { margin-left: auto; display: flex; align-items: center; gap: 8px; text-transform: none; font-weight: 600; }
  .me i { width: 30px; height: 30px; border-radius: 50%; background: var(--lime); color: var(--ink); display: grid; place-items: center; font-style: normal; font-weight: 900; }
  .me button { background: none; border: 0; color: #fff; opacity: .75; cursor: pointer; font-size: 12px; text-decoration: underline; }
  .nm { display: none; }
  @media (min-width: 860px) {
    nav { padding: 14px 30px; gap: 24px; flex-wrap: nowrap; }
    .brand { font-size: 22px; }
    .items { order: 0; width: auto; gap: 24px; }
    .nm { display: inline; }
  }
</style>
```

- [ ] **Step 8: Seitenstile**

An `src/styles/base.css` anhängen:
```css
.page { padding: 24px 16px 48px; max-width: 980px; margin: 0 auto; }
.page h1 { font-size: clamp(36px, 9vw, 56px); margin-bottom: 20px; }
.page h2 { font-weight: 900; text-transform: uppercase; font-size: 20px; margin: 32px 0 10px; }
.notice { border-left: 4px solid var(--ink); padding: 8px 12px; background: rgba(207, 232, 74, .35); font-weight: 600; font-size: 14px; }
.err { color: #9b1c1c; font-size: 13px; font-weight: 600; margin: 4px 0 0; }
.tag { display: inline-block; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; padding: 2px 7px; border: 2px solid var(--ink); border-radius: 3px; }
.tag.lime { background: var(--lime); }
.row { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.row b { font-weight: 800; text-align: right; }
@media (min-width: 700px) { .page { padding: 32px 40px 64px; } }
```

- [ ] **Step 9: Home nutzt Profil aus Session**

In `src/pages/Home.svelte` (wird in Task 9 ohnehin neu geschrieben): Profil-Laden entfernen, `name` aus `auth.profile`:
```svelte
<script lang="ts">
  import headImg from '../../assets/fotos/spielabend-verwaschen.jpg';
  import { auth } from '../lib/session.svelte';
  import Nav from '../components/Nav.svelte';

  const name = $derived(auth.profile?.name ?? '');
</script>

<Nav active="home" />
```
(Rest der Datei unverändert.)

- [ ] **Step 10: App-Routing (Seiten aus Task 8–11 werden dort angelegt; bis dahin nur Home/NotFound)**

`src/App.svelte` Markup-Teil ersetzen:
```svelte
{#if !auth.ready}
  <div class="boot" aria-busy="true"></div>
{:else if !auth.session}
  <Portal />
{:else if route.name === 'home'}
  <Home />
{:else}
  <NotFound />
{/if}
```

- [ ] **Step 11: Tests, Check, Smoke (eingeloggt mit Test-Sitzung)**

Run: `npm test && npm run check`
Expected: grün, 0 Fehler. Lokal `npm run dev`, als jh eingeloggt: Navigation zeigt „Mein Lomitz · Meine Angaben · Zusagen · Einladungen“ (jh ist Admin).

- [ ] **Step 12: Commit**

```bash
git add src
git commit -m "Frontend: Routen für Einladung/Angaben/Admin, Profil mit Rolle in der Session, Datenzugriff, Rollen-Navigation"
```

---

### Task 8: Öffentliches Anmeldeformular

**Files:**
- Create: `src/components/QuestionField.svelte`, `src/pages/Invite.svelte`
- Modify: `src/App.svelte`, `tools/smoke.mjs` (SMOKE_EVAL)

**Interfaces:**
- Consumes: `callFunction` (Task 7), `register` (Task 5), `Question` (Task 3), `formatDateRange`, `formatEuro`.
- Produces: Seite `#/einladung/<code>` (mit und ohne Login erreichbar); `QuestionField` Props `{ q: Question; value: string|boolean|undefined (bindable); error?: string }`; Smoke-Option `SMOKE_EVAL=datei.js` (Skript läuft nach dem Laden, danach weitere `SMOKE_WAIT` ms).

- [ ] **Step 1: QuestionField**

`src/components/QuestionField.svelte`:
```svelte
<script lang="ts">
  import type { Question } from '../lib/core/form.ts';
  let { q, value = $bindable(), error }: { q: Question; value: string | boolean | undefined; error?: string } = $props();
</script>

<div class="field">
  {#if q.type === 'bool'}
    <label class="check">
      <input type="checkbox" checked={value === true} onchange={(e) => (value = e.currentTarget.checked)} />
      <span>{q.label}</span>
    </label>
  {:else if q.type === 'choice'}
    <span class="label">{q.label}{q.required ? ' *' : ''}</span>
    <div class="chips" role="radiogroup" aria-label={q.label}>
      {#each q.options ?? [] as opt}
        <label class="chip" class:on={value === opt}>
          <input type="radio" name={q.key} value={opt} checked={value === opt} onchange={() => (value = opt)} />{opt}
        </label>
      {/each}
    </div>
  {:else}
    <label class="label" for={q.key}>{q.label}{q.required ? ' *' : ''}</label>
    <textarea id={q.key} class="input" rows="3" value={typeof value === 'string' ? value : ''}
      oninput={(e) => (value = e.currentTarget.value)}></textarea>
  {/if}
  {#if error}<p class="err">{error}</p>{/if}
</div>

<style>
  .field { margin-top: 18px; }
  .check { display: flex; gap: 10px; align-items: flex-start; font-weight: 600; cursor: pointer; }
  .check input { width: 22px; height: 22px; accent-color: var(--ink); margin: 0; flex: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { border: 2.5px solid var(--ink); border-radius: 4px; padding: 8px 14px; font-weight: 800; cursor: pointer; background: #fff; }
  .chip.on { background: var(--ink); color: #fff; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .chip:focus-within { outline: 3px solid var(--ink); outline-offset: 2px; }
</style>
```

- [ ] **Step 2: Invite-Seite**

`src/pages/Invite.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import portalImg from '../../assets/fotos/portal-lomizil.jpg';
  import Logo from '../components/Logo.svelte';
  import QuestionField from '../components/QuestionField.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { callFunction } from '../lib/data';
  import { formatDateRange } from '../lib/core/dates.ts';
  import { formatEuro } from '../lib/core/money.ts';
  import type { Question } from '../lib/core/form.ts';

  let { code }: { code: string } = $props();

  type Info = { title: string; starts_on: string; ends_on: string; location: string; price_regular: number; price_reduced: number | null; reduced_label: string };
  type Phase = 'loading' | 'form' | 'invalid' | 'done' | 'already' | 'unreachable';

  let phase = $state<Phase>('loading');
  let info = $state<Info | null>(null);
  let questions = $state<Question[]>([]);
  let name = $state('');
  let email = $state('');
  let answers = $state<Record<string, string | boolean | undefined>>({});
  let errors = $state<Record<string, string>>({});
  let sending = $state(false);

  onMount(async () => {
    try {
      const r = await callFunction<{ status: string; edition?: Info; questions?: Question[] }>('register', { action: 'info', code });
      if (r.status !== 'ok') { phase = 'invalid'; return; }
      info = r.edition!;
      questions = r.questions!;
      phase = 'form';
    } catch {
      phase = 'unreachable';
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    sending = true;
    errors = {};
    try {
      const r = await callFunction<{ status: string; errors?: Record<string, string> }>('register', {
        action: 'submit', code, name, email, answers,
      });
      if (r.status === 'errors') errors = r.errors ?? {};
      else if (r.status === 'ok') phase = 'done';
      else if (r.status === 'already') phase = 'already';
      else phase = 'invalid';
    } catch {
      phase = 'unreachable';
    }
    sending = false;
  }
</script>

{#if phase === 'unreachable'}
  <Unreachable />
{:else}
  <main class="bg" style={`background-image:url(${portalImg})`}>
    <div class="box">
      <h1 class="h-display"><Logo />{#if info}<br />{info.starts_on.slice(0, 4)}{/if}</h1>

      {#if phase === 'loading'}
        <p class="sub">Einladung wird geprüft …</p>
      {:else if phase === 'invalid'}
        <p class="sub">Dieser Einladungslink gilt nicht (mehr).</p>
        <p>Melde dich bitte bei der Orga – sie schickt dir einen neuen.</p>
      {:else if phase === 'done'}
        <p class="sub">Fast geschafft!</p>
        <p>Deine Anmeldung ist da. Wir haben dir eine Mail mit deinem Login-Link geschickt. Die Orga meldet sich, ob du dabei bist oder auf der Warteliste stehst.</p>
      {:else if phase === 'already'}
        <p class="sub">Du bist schon angemeldet.</p>
        <p><a class="btn" href="#/">Login-Link anfordern</a></p>
      {:else if info}
        <p class="sub">Spielewochenende<br />{formatDateRange(info.starts_on, info.ends_on)} · {info.location}</p>
        <p class="price">
          Beitrag {formatEuro(Number(info.price_regular))}
          {#if info.price_reduced !== null} · ermäßigt {formatEuro(Number(info.price_reduced))}{/if}
        </p>
        <form onsubmit={submit} novalidate>
          <div class="field">
            <label class="label" for="name">Dein Name *</label>
            <input id="name" class="input" autocomplete="name" bind:value={name} />
            {#if errors.name}<p class="err">{errors.name}</p>{/if}
          </div>
          <div class="field">
            <label class="label" for="email">Deine E-Mail *</label>
            <input id="email" class="input" type="email" autocomplete="email" bind:value={email} />
            {#if errors.email}<p class="err">{errors.email}</p>{/if}
          </div>
          {#each questions as q (q.key)}
            <QuestionField {q} bind:value={answers[q.key]} error={errors[q.key]} />
          {/each}
          <button class="btn" type="submit" disabled={sending}>{sending ? 'Wird gesendet …' : 'Verbindlich anmelden'}</button>
        </form>
      {/if}
    </div>
  </main>
{/if}

<style>
  .bg { min-height: 100vh; background-size: cover; background-position: center 60%; padding: 16px; }
  .box { background: var(--lime); padding: 28px 24px; max-width: 560px; }
  h1 { font-size: clamp(52px, 15vw, 80px); }
  .sub { font-weight: 800; font-size: 20px; line-height: 1.15; margin: 18px 0 8px; }
  .price { font-weight: 600; margin: 0 0 6px; }
  .field { margin-top: 18px; }
  .btn { margin-top: 24px; }
  @media (min-width: 700px) { .bg { padding: 44px; } .box { padding: 34px; } }
</style>
```

- [ ] **Step 3: App – Einladung auch ohne Login**

`src/App.svelte`: Import `import Invite from './pages/Invite.svelte';` und Markup:
```svelte
{#if !auth.ready}
  <div class="boot" aria-busy="true"></div>
{:else if route.name === 'invite'}
  <Invite code={route.code} />
{:else if !auth.session}
  <Portal />
{:else if route.name === 'home'}
  <Home />
{:else}
  <NotFound />
{/if}
```

- [ ] **Step 4: Smoke-Skript um SMOKE_EVAL erweitern**

In `tools/smoke.mjs`: Kopfkommentar ergänzen `// SMOKE_EVAL=datei.js → Skript nach dem Laden ausführen (z. B. Formular ausfüllen), danach erneut SMOKE_WAIT ms warten.` und direkt nach `await sleep(Number(process.env.SMOKE_WAIT ?? 4000));` einfügen:
```js
if (process.env.SMOKE_EVAL) {
  await send('Runtime.evaluate', { expression: readFileSync(process.env.SMOKE_EVAL, 'utf8'), awaitPromise: true });
  await sleep(Number(process.env.SMOKE_WAIT ?? 4000));
}
```

- [ ] **Step 5: End-to-End lokal mit Test-Einladung**

Test-Einladung per Node anlegen (Secret aus `.env.test.local`), Formular im Browser ausfüllen lassen, danach aufräumen. Skript `tools/e2e-invite.mjs`:
```js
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
```

Run: `npm run dev` (läuft), dann `node --env-file=.env.test.local tools/e2e-invite.mjs`
Expected: `Anmeldung in DB: {"status":"registered",...}`, `E2E OK`. Zusätzlich `npm run smoke -- "http://localhost:5173/lomitz/#/einladung/gibtsnichtgibtsnicht" "gilt nicht"` → `SMOKE OK`.

- [ ] **Step 6: Check + Commit**

Run: `npm test && npm run check`
```bash
git add src tools
git commit -m "Anmeldeformular per Einladungslink (feste + eigene Fragen), E2E-Skript"
```

---

### Task 9: „Mein Lomitz“ – Status, Beitrag, Überweisung, Absagen

**Files:**
- Modify: `src/pages/Home.svelte` (komplett)

**Interfaces:**
- Consumes: `activeEdition`, `myRegistration`, `auth.profile`, `STATUS_LABEL`, `formatDateRange`, `formatEuro`, `amountFor`, `paymentReference`, `cancelFeeApplies`, `formatDateTime`.
- Produces: Home mit Zuständen laden / nicht erreichbar / nicht angemeldet / angemeldet; Absage setzt `status='cancelled'` (DB-Wächter setzt `cancelled_at`).

- [ ] **Step 1: Home komplett**

`src/pages/Home.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import headImg from '../../assets/fotos/spielabend-verwaschen.jpg';
  import Nav from '../components/Nav.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, myRegistration, type Edition, type Registration } from '../lib/data';
  import { formatDateRange, formatDateTime } from '../lib/core/dates.ts';
  import { amountFor, formatEuro, paymentReference } from '../lib/core/money.ts';
  import { cancelFeeApplies } from '../lib/core/deadlines.ts';
  import { STATUS_LABEL } from '../lib/core/types.ts';

  const name = $derived(auth.profile?.name ?? '');
  let edition = $state<Edition | null>(null);
  let reg = $state<Registration | null>(null);
  let loading = $state(true);
  let unreachable = $state(false);
  let confirmCancel = $state(false);
  let cancelling = $state(false);

  onMount(load);

  async function load() {
    try {
      edition = await activeEdition();
      reg = await myRegistration(edition.id);
    } catch {
      unreachable = true;
    }
    loading = false;
  }

  async function cancel() {
    if (!reg) return;
    cancelling = true;
    const { data, error } = await supabase.from('registrations').update({ status: 'cancelled' })
      .eq('id', reg.id).select('*').single();
    cancelling = false;
    confirmCancel = false;
    if (!error) reg = data as Registration;
  }

  const amount = $derived(reg && edition ? Number(reg.amount ?? amountFor(reg.price_category, edition)) : 0);
  const feeApplies = $derived(edition ? cancelFeeApplies(new Date(), edition) : false);
</script>

{#if unreachable}
  <Unreachable />
{:else}
  <Nav active="home" />
  <header class="head" style={`background-image:url(${headImg})`}>
    <h1 class="h-display">Moin{name ? ` ${name.split(' ')[0]}` : ''}!</h1>
  </header>

  {#if !loading && edition}
    <div class="grid">
      <section class="cell">
        <div class="lab">Dein Status</div>
        {#if !reg}
          <p>Für {edition.title} bist du noch nicht angemeldet. Die Anmeldung läuft über einen Einladungslink der Orga.</p>
        {:else}
          <div class="st" class:off={reg.status === 'cancelled'}>{STATUS_LABEL[reg.status]}</div>
          {#if reg.status === 'registered'}<p class="hint">Die Orga meldet sich bald, ob du dabei bist.</p>{/if}
          {#if reg.status === 'waitlist'}<p class="hint">Sobald ein Platz frei wird, rückst du nach und bekommst eine Mail.</p>{/if}
          <div class="rows">
            <div class="row"><span>Zeitraum</span><b>{formatDateRange(edition.starts_on, edition.ends_on)}</b></div>
            <div class="row"><span>Beitrag</span><b>{formatEuro(amount)}</b></div>
            {#if reg.status === 'confirmed'}
              <div class="row"><span>Bezahlt</span><b>{reg.paid ? 'ja' : 'noch offen'}</b></div>
            {/if}
            <div class="row"><span>Angemeldet am</span><b>{formatDateTime(reg.registered_at)}</b></div>
          </div>
          {#if reg.status === 'confirmed' && !reg.paid}
            <div class="pay">
              <b>Überweisung:</b> {edition.bank_recipient} · {edition.bank_iban}<br />
              Betrag: <b>{formatEuro(amount)}</b><br />
              Verwendungszweck: <b>{paymentReference(edition.payment_reference_pattern, name, edition)}</b>
            </div>
          {/if}
          {#if reg.status !== 'cancelled'}
            {#if !confirmCancel}
              <button class="btn btn-o cancel" onclick={() => (confirmCancel = true)}>Absagen</button>
            {:else}
              <div class="confirm">
                <p><b>Wirklich absagen?</b> Dein Platz geht an die nächste Person auf der Warteliste.</p>
                {#if feeApplies}
                  <p class="notice">Der Stichtag ({edition.cancel_fee_after?.split('-').reverse().join('.')}) ist vorbei: Wer jetzt ohne Ersatzperson absagt, beteiligt sich an den schon angefallenen Kosten.</p>
                {/if}
                <button class="btn" onclick={cancel} disabled={cancelling}>Ja, absagen</button>
                <button class="btn btn-o" onclick={() => (confirmCancel = false)}>Doch nicht</button>
              </div>
            {/if}
          {/if}
        {/if}
      </section>
      <section class="cell">
        <div class="lab">Deine Spiele</div>
        <p>Bald trägst du hier ein, welche Spiele du mitbringst.</p>
      </section>
    </div>
  {/if}
{/if}

<style>
  .head { height: 170px; background-size: cover; background-position: center; display: flex; align-items: flex-end; padding: 0 16px 20px; }
  h1 { font-size: clamp(40px, 11vw, 64px); background: var(--lime); padding: 6px 14px 2px; display: inline-block; }
  .grid { display: grid; }
  .cell { padding: 24px 16px; border-bottom: 2px solid var(--ink); }
  .lab { font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  .st { display: inline-block; margin-top: 8px; background: var(--lime); font-weight: 900; font-size: 26px; text-transform: uppercase; padding: 4px 12px; }
  .st.off { background: transparent; box-shadow: inset 0 0 0 2.5px var(--ink); }
  .hint { margin: 10px 0 0; font-size: 14px; }
  .rows { margin-top: 14px; }
  .pay { background: var(--ink); color: #fff; padding: 14px 16px; margin-top: 14px; font-size: 14px; line-height: 1.6; border-radius: 4px; }
  .pay b { color: var(--lime); }
  .cancel { margin-top: 18px; width: auto; padding: 10px 18px; }
  .confirm { margin-top: 18px; display: grid; gap: 10px; }
  .confirm p { margin: 0; }
  @media (min-width: 700px) {
    .head { height: 210px; padding: 0 40px 26px; }
    .grid { grid-template-columns: 1.2fr 1fr; }
    .cell { padding: 26px 40px; }
    .cell + .cell { border-left: 2px solid var(--ink); }
  }
</style>
```

- [ ] **Step 2: Check + lokal ansehen**

Run: `npm run check`, dann `npm run dev`. jh (eingeloggt, ohne Anmeldung) sieht „noch nicht angemeldet“. Mit Test-Anmeldung (E2E-Skript ohne Aufräumen ist nicht nötig): Sichtprüfung erfolgt in Task 12.
Expected: 0 Fehler.

- [ ] **Step 3: Commit**

```bash
git add src/pages/Home.svelte
git commit -m "Mein Lomitz: Status, Beitrag, Überweisungsdaten, Absagen mit Stichtag-Hinweis"
```

---

### Task 10: Meine Angaben + Account löschen

**Files:**
- Create: `src/pages/MyDetails.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `activeEdition`, `myRegistration`, `buildQuestions`, `validateAnswers`, `QuestionField`, `refreshProfile`, `callFunction('delete-account')`, `signOut`.
- Produces: Seite `#/angaben`. Ermäßigungs-Frage wird hier **nicht** angezeigt (Preiskategorie ändert nur die Orga); ihr bisheriger Wert bleibt in `answers` erhalten.

- [ ] **Step 1: Seite**

`src/pages/MyDetails.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import QuestionField from '../components/QuestionField.svelte';
  import { auth, refreshProfile, signOut } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, myRegistration, type Registration } from '../lib/data';
  import { buildQuestions, validateAnswers, type Question } from '../lib/core/form.ts';

  let name = $state(auth.profile?.name ?? '');
  let reg = $state<Registration | null>(null);
  let questions = $state<Question[]>([]);
  let answers = $state<Record<string, string | boolean | undefined>>({});
  let errors = $state<Record<string, string>>({});
  let saved = $state(false);
  let saving = $state(false);
  let confirmDelete = $state(false);
  let deleting = $state(false);
  let failed = $state<string | null>(null);

  onMount(async () => {
    const ed = await activeEdition();
    reg = await myRegistration(ed.id);
    questions = buildQuestions(ed.form_config, ed).filter((q) => q.key !== 'reduced');
    if (reg) answers = { ...reg.answers };
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    saved = false;
    failed = null;
    const n = name.trim().slice(0, 80);
    errors = n ? {} : { name: 'Bitte gib deinen Namen an' };
    let clean: Record<string, string | boolean> = {};
    if (reg) {
      const v = validateAnswers(questions, answers);
      errors = { ...errors, ...v.errors };
      clean = { ...v.answers, ...(reg.answers.reduced !== undefined ? { reduced: reg.answers.reduced } : {}) };
    }
    if (Object.keys(errors).length) return;
    saving = true;
    const p = await supabase.from('profiles').update({ name: n }).eq('id', auth.profile!.id);
    const r = reg ? await supabase.from('registrations').update({ answers: clean }).eq('id', reg.id) : { error: null };
    saving = false;
    if (p.error || r.error) { failed = 'Speichern hat nicht geklappt. Versuch es noch mal.'; return; }
    await refreshProfile();
    saved = true;
  }

  async function deleteAccount() {
    deleting = true;
    const r = await callFunction<{ ok?: boolean }>('delete-account', {}).catch(() => ({ ok: false }));
    deleting = false;
    if (r.ok) await signOut();
    else failed = 'Löschen hat nicht geklappt. Bitte melde dich bei der Orga.';
  }
</script>

<Nav active="details" />
<main class="page">
  <h1 class="h-display">Meine Angaben</h1>
  <form onsubmit={save} novalidate>
    <label class="label" for="name">Name</label>
    <input id="name" class="input" bind:value={name} autocomplete="name" />
    {#if errors.name}<p class="err">{errors.name}</p>{/if}
    <p class="mail">Mail: {auth.profile?.email}</p>

    {#if reg}
      {#each questions as q (q.key)}
        <QuestionField {q} bind:value={answers[q.key]} error={errors[q.key]} />
      {/each}
      {#if reg.answers.reduced !== undefined}
        <p class="notice">Ermäßigung: {reg.answers.reduced ? 'ja' : 'nein'} – ändern kann das nur die Orga.</p>
      {/if}
    {/if}

    <button class="btn save" type="submit" disabled={saving}>{saving ? 'Speichert …' : 'Speichern'}</button>
    {#if saved}<p class="notice" role="status">Gespeichert.</p>{/if}
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  </form>

  <h2>Account löschen</h2>
  {#if !confirmDelete}
    <button class="btn btn-o del" onclick={() => (confirmDelete = true)}>Account löschen</button>
  {:else}
    <p><b>Endgültig löschen?</b> Deine Anmeldung, deine Angaben und deine Spiele sind danach weg. Willst du nur nicht kommen, sag lieber auf „Mein Lomitz“ ab.</p>
    <div class="two">
      <button class="btn" onclick={deleteAccount} disabled={deleting}>Ja, alles löschen</button>
      <button class="btn btn-o" onclick={() => (confirmDelete = false)}>Doch nicht</button>
    </div>
  {/if}
</main>

<style>
  form { max-width: 560px; }
  .mail { font-size: 14px; opacity: .7; margin: 8px 0 0; }
  .save { margin-top: 26px; }
  .notice { margin-top: 14px; }
  .del { width: auto; padding: 10px 18px; }
  .two { display: grid; gap: 10px; max-width: 560px; }
</style>
```

- [ ] **Step 2: Route einhängen**

`src/App.svelte`: Import `import MyDetails from './pages/MyDetails.svelte';`, im Markup vor `{:else}` (NotFound):
```svelte
{:else if route.name === 'details'}
  <MyDetails />
```

- [ ] **Step 3: Check + Commit**

Run: `npm run check && npm test`
```bash
git add src
git commit -m "Meine Angaben: Name und Antworten ändern, Account löschen"
```

---

### Task 11: Admin – Einladungslinks und Zusagen

**Files:**
- Create: `src/pages/AdminInvites.svelte`, `src/pages/AdminAdmission.svelte`
- Modify: `src/App.svelte`

**Interfaces:**
- Consumes: `newInviteCode`, `activeEdition`, `callFunction('set-status')`, `sortForAdmission`, `freeSeats`, `nextFromWaitlist`, `hasPriority`, `STATUS_ADMIN`, `formatDateTime`.
- Produces: `#/admin/einladungen`, `#/admin/zusagen` (nur Rolle `admin`, sonst NotFound).

- [ ] **Step 1: Einladungen**

`src/pages/AdminInvites.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, type Edition } from '../lib/data';
  import { newInviteCode } from '../lib/core/invite.ts';

  type Invite = { id: string; code: string; label: string; kind: 'returning' | 'normal'; max_uses: number | null; use_count: number; disabled: boolean };

  let edition = $state<Edition | null>(null);
  let invites = $state<Invite[]>([]);
  let label = $state('');
  let kind = $state<'returning' | 'normal'>('normal');
  let maxUses = $state('');
  let copied = $state<string | null>(null);
  let failed = $state<string | null>(null);

  const base = location.origin + location.pathname;
  const linkOf = (c: string) => `${base}#/einladung/${c}`;

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    const { data } = await supabase.from('invites').select('id, code, label, kind, max_uses, use_count, disabled')
      .eq('edition_id', edition!.id).order('created_at', { ascending: false });
    invites = (data ?? []) as Invite[];
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    const n = maxUses.trim() === '' ? null : Math.max(1, Math.floor(Number(maxUses)));
    const { error } = await supabase.from('invites').insert({
      edition_id: edition!.id, code: newInviteCode(), label: label.trim() || 'Einladung', kind, max_uses: n,
    });
    if (error) { failed = 'Anlegen hat nicht geklappt.'; return; }
    label = '';
    maxUses = '';
    await load();
  }

  async function toggle(i: Invite) {
    await supabase.from('invites').update({ disabled: !i.disabled }).eq('id', i.id);
    await load();
  }

  async function copy(i: Invite) {
    await navigator.clipboard.writeText(linkOf(i.code));
    copied = i.id;
    setTimeout(() => (copied = null), 1500);
  }
</script>

<Nav active="admin-invites" />
<main class="page">
  <h1 class="h-display">Einladungen</h1>
  <form class="new" onsubmit={create}>
    <div>
      <label class="label" for="lbl">Bezeichnung</label>
      <input id="lbl" class="input" placeholder="z. B. Stammgäste 2026" bind:value={label} />
    </div>
    <div>
      <span class="label">Typ</span>
      <div class="seg">
        <label class:on={kind === 'returning'}><input type="radio" bind:group={kind} value="returning" />Stammgast</label>
        <label class:on={kind === 'normal'}><input type="radio" bind:group={kind} value="normal" />Normal</label>
      </div>
    </div>
    <div>
      <label class="label" for="max">Max. Anmeldungen</label>
      <input id="max" class="input" inputmode="numeric" placeholder="unbegrenzt" bind:value={maxUses} />
    </div>
    <button class="btn" type="submit">Link anlegen</button>
  </form>
  {#if failed}<p class="err">{failed}</p>{/if}

  <h2>Links</h2>
  {#each invites as i (i.id)}
    <div class="inv" class:off={i.disabled}>
      <div class="top">
        <b>{i.label}</b>
        <span class="tag" class:lime={i.kind === 'returning'}>{i.kind === 'returning' ? 'Stammgast' : 'Normal'}</span>
        {#if i.disabled}<span class="tag">gesperrt</span>{/if}
      </div>
      <code>{linkOf(i.code)}</code>
      <div class="bottom">
        <span>Genutzt: {i.use_count}{i.max_uses !== null ? ` von ${i.max_uses}` : ''}</span>
        <button class="lnk" onclick={() => copy(i)}>{copied === i.id ? 'Kopiert ✓' : 'Link kopieren'}</button>
        <button class="lnk" onclick={() => toggle(i)}>{i.disabled ? 'Entsperren' : 'Sperren'}</button>
      </div>
    </div>
  {:else}
    <p>Noch keine Links.</p>
  {/each}
</main>

<style>
  .new { display: grid; gap: 14px; max-width: 560px; }
  .seg { display: flex; }
  .seg label { flex: 1; text-align: center; border: 2.5px solid var(--ink); padding: 10px; font-weight: 800; cursor: pointer; }
  .seg label + label { border-left: 0; }
  .seg label.on { background: var(--ink); color: #fff; }
  .seg input { position: absolute; opacity: 0; pointer-events: none; }
  .inv { border-top: 4px solid var(--ink); padding: 12px 0 14px; }
  .inv.off { opacity: .55; }
  .top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  code { display: block; font-size: 13px; margin: 6px 0; word-break: break-all; }
  .bottom { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; font-size: 14px; }
  .lnk { background: none; border: 0; padding: 0; font-weight: 800; text-decoration: underline; cursor: pointer; }
</style>
```

- [ ] **Step 2: Zusagen**

`src/pages/AdminAdmission.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, type Edition, type Registration } from '../lib/data';
  import { freeSeats, hasPriority, nextFromWaitlist, sortForAdmission } from '../lib/core/admission.ts';
  import { STATUS_ADMIN, type RegStatus } from '../lib/core/types.ts';
  import { formatDateTime } from '../lib/core/dates.ts';

  type Row = Registration & { profiles: { name: string; email: string } };

  let edition = $state<Edition | null>(null);
  let regs = $state<Row[]>([]);
  let busy = $state<string | null>(null);
  let message = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    const { data } = await supabase.from('registrations').select('*, profiles(name, email)').eq('edition_id', edition!.id);
    regs = (data ?? []) as Row[];
  }

  const sorted = $derived(edition ? sortForAdmission(regs, edition) : []);
  const cancelled = $derived(regs.filter((r) => r.status === 'cancelled'));
  const free = $derived(edition ? freeSeats(regs, edition) : 0);
  const suggestion = $derived(edition ? nextFromWaitlist(regs, edition) : null);

  async function setStatus(r: Row, status: Exclude<RegStatus, 'cancelled'>) {
    busy = r.id;
    message = null;
    const res = await callFunction<{ ok?: boolean; mail?: string; error?: string }>('set-status', { registration_id: r.id, status });
    busy = null;
    if (!res.ok) { message = 'Das hat nicht geklappt.'; return; }
    const mailText = res.mail === 'sent' ? 'Mail ist raus.' : res.mail === 'failed' ? '⚠ Mail konnte nicht verschickt werden.' : '';
    message = `${r.profiles.name}: ${STATUS_ADMIN[status]}. ${mailText}`;
    await load();
  }
</script>

<Nav active="admin-admission" />
<main class="page">
  <h1 class="h-display">Zusagen</h1>
  {#if edition}
    <p class="free"><b>Frei: {free} von {edition.capacity}</b></p>
    {#if suggestion}
      <p class="notice">Platz frei – Vorschlag: <b>{suggestion.profiles.name}</b>
        ({STATUS_ADMIN[suggestion.status]}{hasPriority(suggestion, edition) ? ', Stammgast in Frist' : ''})</p>
    {/if}
    {#if message}<p class="notice" role="status">{message}</p>{/if}

    <h2>Reihenfolge nach Regel</h2>
    <p class="expl">Stammgäste, die sich bis {edition.returning_deadline?.split('-').reverse().join('.') ?? '–'} angemeldet haben, zuerst; danach alle nach Anmeldezeit.</p>
    {#each sorted as r, i (r.id)}
      <div class="reg">
        <div class="who">
          <span class="nr">{i + 1}</span>
          <div>
            <b>{r.profiles.name}</b>
            {#if hasPriority(r, edition)}<span class="tag lime">Stammgast</span>{:else if r.is_returning}<span class="tag">Stammgast, nach Frist</span>{/if}
            <div class="meta">{formatDateTime(r.registered_at)} · {r.profiles.email}</div>
          </div>
          <span class="tag" class:lime={r.status === 'confirmed'}>{STATUS_ADMIN[r.status]}</span>
        </div>
        <div class="acts">
          <button class="btn" disabled={busy === r.id || r.status === 'confirmed'} onclick={() => setStatus(r, 'confirmed')}>Dabei</button>
          <button class="btn btn-o" disabled={busy === r.id || r.status === 'waitlist'} onclick={() => setStatus(r, 'waitlist')}>Warteliste</button>
          {#if r.status !== 'registered'}
            <button class="lnk" disabled={busy === r.id} onclick={() => setStatus(r, 'registered')}>zurücksetzen</button>
          {/if}
        </div>
      </div>
    {:else}
      <p>Noch keine Anmeldungen.</p>
    {/each}

    {#if cancelled.length}
      <h2>Abgesagt</h2>
      {#each cancelled as r (r.id)}
        <div class="reg off"><b>{r.profiles.name}</b> <span class="meta">abgesagt {r.cancelled_at ? formatDateTime(r.cancelled_at) : ''}</span></div>
      {/each}
    {/if}
  {/if}
</main>

<style>
  .free { font-size: 18px; margin: 0 0 12px; }
  .expl { font-size: 14px; opacity: .75; margin-top: -4px; }
  .reg { border-top: 2px solid var(--ink); padding: 12px 0; }
  .reg.off { opacity: .6; }
  .who { display: grid; grid-template-columns: 28px 1fr auto; gap: 10px; align-items: start; }
  .nr { font-weight: 900; font-size: 18px; }
  .meta { font-size: 13px; opacity: .7; }
  .acts { display: flex; gap: 8px; margin-top: 10px; align-items: center; }
  .acts .btn { width: auto; padding: 9px 14px; font-size: 12px; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; }
  .tag { margin-left: 6px; }
</style>
```

- [ ] **Step 3: Routen (nur Admin)**

`src/App.svelte`: Imports
```ts
  import AdminInvites from './pages/AdminInvites.svelte';
  import AdminAdmission from './pages/AdminAdmission.svelte';
```
Markup vor `{:else}` (NotFound):
```svelte
{:else if route.name === 'admin-invites' && auth.profile?.role === 'admin'}
  <AdminInvites />
{:else if route.name === 'admin-admission' && auth.profile?.role === 'admin'}
  <AdminAdmission />
```

- [ ] **Step 4: Check + Commit**

Run: `npm run check && npm test`
```bash
git add src
git commit -m "Admin: Einladungslinks anlegen/kopieren/sperren, Zusagen nach Wartelisten-Regel mit Nachrücker-Vorschlag"
```

---

### Task 12: Deploy, Gesamtprüfung, Übergabe-Schritte

**Files:**
- Modify: `README.md` (Functions, E2E), Memory

- [ ] **Step 1: Alles grün lokal**

Run: `npm test && npm run check && npm run test:rls && npm run deploy:functions`
Expected: alles grün, 3 Functions deployt.

- [ ] **Step 2: Push + Deploy beobachten**

```bash
gh auth switch --user pluviodev
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push
gh run watch --repo pluviodev/lomitz --exit-status $(gh run list --repo pluviodev/lomitz --workflow deploy.yml --limit 1 --json databaseId -q '.[0].databaseId')
gh auth switch --user JHFinalHQ
```
Expected: Deploy ✓.

- [ ] **Step 3: E2E gegen Live**

Run: `node --env-file=.env.test.local tools/e2e-invite.mjs https://pluviodev.github.io/lomitz/`
Expected: `E2E OK`. Außerdem `npm run smoke -- "https://pluviodev.github.io/lomitz/#/einladung/gibtsnichtgibtsnicht" "gilt nicht"` → `SMOKE OK`.

- [ ] **Step 4: README ergänzen**

Unter „Entwickeln“ anhängen:
```markdown
    npm run deploy:functions     # Edge Functions (register, set-status, delete-account)
    node --env-file=.env.test.local tools/e2e-invite.mjs [basis-url]   # Anmelde-Flow im Browser

Mails: Gmail-SMTP über Function-Secrets `SMTP_USER`/`SMTP_PASS` (Port 465). Ohne Secrets wird nichts verschickt, `mail_log` vermerkt „SMTP nicht eingerichtet“. `@example.com` wird nie verschickt.
```

- [ ] **Step 5: Commit + Push**

```bash
git add README.md
git commit -m "README: Functions, E2E, Mail-Hinweise"
```
(Push wie Step 2.)

- [ ] **Step 6: Übergabe an jh (Text, nicht Code)**

jh testet als Admin live: Einladungslink anlegen → in privatem Fenster öffnen → mit **eigener zweiter Mail** anmelden → als Admin „Dabei“ setzen → als Teilnehmer Status/Überweisung sehen → absagen → Admin sieht Nachrücker-Vorschlag.
Mails gehen erst nach Gmail-Einrichtung (F): App-Passwort per Desktop-Datei → `supabase secrets set --env-file <tmp>` (Datei sofort löschen), Supabase Auth → SMTP (smtp.gmail.com, 465), danach Mailvorlage Magic Link (D3).

## Abschluss M2

- [ ] Alle Tests grün (Vitest, RLS + Functions, E2E live).
- [ ] Memory `project_lomitz_portal.md`: M2 fertig, offene Punkte (Gmail/SMTP, D3).
- [ ] Plan M3 (Spiele) schreiben.
