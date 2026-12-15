import { describe, expect, it } from 'vitest';
import { countdownText, dutiesOn, openingOf, openingText, stayDays, validateDetails, type DetailsInput } from './commitment.ts';

describe('openingOf', () => {
  const now = new Date('2027-01-10T17:00:00Z');
  it('ohne Zeitpunkt → unset', () => {
    expect(openingOf(null, now)).toEqual({ state: 'unset' });
  });
  it('Zukunft → soon, Vergangenheit/jetzt → open', () => {
    expect(openingOf('2027-01-10T17:00:01Z', now).state).toBe('soon');
    expect(openingOf('2027-01-10T17:00:00Z', now).state).toBe('open');
    expect(openingOf('2026-12-01T00:00:00Z', now).state).toBe('open');
  });
});

describe('openingText', () => {
  const now = new Date('2027-01-10T17:00:00Z');
  it('Termin folgt / ab sofort / ab Datum in Berliner Zeit', () => {
    expect(openingText(null, now)).toContain('noch bekannt');
    expect(openingText('2027-01-01T00:00:00Z', now)).toBe('ab sofort');
    expect(openingText('2027-01-15T17:00:00Z', now)).toBe('ab 15.01.2027, 18:00 Uhr');
  });
});

describe('countdownText', () => {
  const now = new Date('2027-01-10T17:00:00Z');
  it('Tage / Stunden+Minuten / Minuten / gleich', () => {
    expect(countdownText('2027-01-13T18:00:00Z', now)).toBe('noch 3 Tage');
    expect(countdownText('2027-01-11T16:00:00Z', now)).toBe('noch 23 Std');
    expect(countdownText('2027-01-10T19:14:00Z', now)).toBe('noch 2 Std 14 Min');
    expect(countdownText('2027-01-10T17:05:00Z', now)).toBe('noch 5 Min');
    expect(countdownText('2027-01-10T17:00:20Z', now)).toBe('gleich geht’s los');
  });
});

describe('dutiesOn', () => {
  it('ohne Tage = jeden Tag, sonst nur an den eingetragenen', () => {
    const all = { id: 'a', name: 'Kochen', sort: 0, days: null };
    const fr = { id: 'b', name: 'Grillen', sort: 1, days: ['2027-03-12'] };
    expect(dutiesOn([all, fr], '2027-03-12').map((d) => d.id)).toEqual(['a', 'b']);
    expect(dutiesOn([all, fr], '2027-03-13').map((d) => d.id)).toEqual(['a']);
  });
});

describe('stayDays', () => {
  const days = ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14'];
  it('nur Tage von Anreise bis Abreise', () => {
    expect(stayDays(days, '2027-03-12', '2027-03-13')).toEqual(['2027-03-12', '2027-03-13']);
  });
  it('Abreise vor Anreise → leer', () => {
    expect(stayDays(days, '2027-03-13', '2027-03-12')).toEqual([]);
  });
});

describe('validateDetails', () => {
  const days = ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14'];
  const ok: DetailsInput = {
    arrival: '2027-03-11', departure: '2027-03-14',
    choices: { '2027-03-11': null, '2027-03-12': 'koch', '2027-03-13': null, '2027-03-14': null },
    ride_mode: 'self', ride_from: '', ride_seats: null,
  };
  it('Mitfahrt ist Pflicht; Auto braucht Ort und Plätze, Suche braucht Ort', () => {
    expect(validateDetails({ ...ok, ride_mode: null }, days, 1).ride).toBeTruthy();
    expect(validateDetails({ ...ok, ride_mode: 'car', ride_from: 'Hamburg', ride_seats: null }, days, 1).ride).toBeTruthy();
    expect(validateDetails({ ...ok, ride_mode: 'car', ride_from: ' ', ride_seats: 2 }, days, 1).ride).toBeTruthy();
    expect(validateDetails({ ...ok, ride_mode: 'car', ride_from: 'Hamburg', ride_seats: 2 }, days, 1)).toEqual({});
    expect(validateDetails({ ...ok, ride_mode: 'seek', ride_from: '' }, days, 1).ride).toBeTruthy();
    expect(validateDetails({ ...ok, ride_mode: 'seek', ride_from: 'Berlin' }, days, 1)).toEqual({});
  });
  it('vollständig → keine Fehler', () => {
    expect(validateDetails(ok, days, 1)).toEqual({});
  });
  it('An-/Abreise müssen Tage der Ausgabe sein, Abreise nicht vor Anreise', () => {
    expect(validateDetails({ ...ok, arrival: '2027-03-10' }, days, 1).arrival).toBeTruthy();
    expect(validateDetails({ ...ok, arrival: '2027-03-13', departure: '2027-03-12' }, days, 1).departure).toBeTruthy();
  });
  it('jeder Tag vor Ort braucht eine Wahl (auch „nichts“), Tage außerhalb zählen nicht', () => {
    const e = validateDetails({ ...ok, arrival: '2027-03-12', choices: { '2027-03-12': 'koch' } }, days, 1);
    expect(e['day:2027-03-13']).toBeTruthy();
    expect(e['day:2027-03-11']).toBeUndefined();
  });
  it('mindestens ein Spiel ist Pflicht', () => {
    expect(validateDetails(ok, days, 0).games).toBeTruthy();
  });
});
