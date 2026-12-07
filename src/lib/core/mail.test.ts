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
