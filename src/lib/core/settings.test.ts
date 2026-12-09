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
