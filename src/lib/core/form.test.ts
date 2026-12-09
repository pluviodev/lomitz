import { describe, expect, it } from 'vitest';
import { buildQuestions, makeQuestion, parseOptions, priceCategoryFrom, validateAnswers } from './form.ts';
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
