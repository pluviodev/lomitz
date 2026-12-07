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
