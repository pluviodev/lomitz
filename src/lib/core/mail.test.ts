import { describe, expect, it } from 'vitest';
import { buildMail, DEFAULT_MAILS, lastMailProblem, mailVars } from './mail.ts';

const e = {
  title: 'Lomitz 2027', location: 'LOMIZIL', address: 'Lomitz, Wendland', starts_on: '2027-03-11', ends_on: '2027-03-14', bank_recipient: 'Lomitz-Orga',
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

describe('M6-Mails', () => {
  it('Frist und Freischaltung werden eingesetzt', () => {
    const v = mailVars(e, { name: 'Mara', portalLink: 'https://x/', deadline: '12.01.2027, 18:00 Uhr', opening: 'ab sofort' });
    expect(buildMail('reserved', null, v).text).toContain('bis 12.01.2027, 18:00 Uhr');
    expect(buildMail('registered', null, v).text).toContain('ab sofort');
    expect(buildMail('open', null, v).text).toContain('https://x/');
  });
});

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
