import { describe, expect, it } from 'vitest';
import { berlinDate, freeSeats, hasPriority, nextFromWaitlist, sortForAdmission } from './admission.ts';
import type { RegCore } from './types.ts';

const ed = { capacity: 2, returning_deadline: '2027-01-31' };
const r = (id: string, status: RegCore['status'], is_returning: boolean, registered_at: string, is_orga = false): RegCore =>
  ({ id, status, is_orga, is_returning, registered_at });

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
  it('Orga-Team vor allen, auch nach der Frist', () => {
    const regs = [
      r('stamm', 'registered', true, '2027-01-20T10:00:00Z'),
      r('orga', 'registered', false, '2027-02-20T10:00:00Z', true),
      r('neu', 'registered', false, '2027-01-01T10:00:00Z'),
    ];
    expect(sortForAdmission(regs, ed).map((x) => x.id)).toEqual(['orga', 'stamm', 'neu']);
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
  it('reservierte Plätze sind belegt', () => {
    expect(freeSeats([r('a', 'reserved', false, 'x'), r('b', 'expired', false, 'x')], ed)).toBe(1);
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
