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
    expect(answers).toEqual({ cooking: true, children: '2', reduced: false, notes: 'Laktose', custom_bahn: true });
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
