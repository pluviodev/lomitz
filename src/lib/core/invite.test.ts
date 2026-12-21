import { describe, expect, it } from 'vitest';
import { newInviteCode, unpromisedSeats, validateInvite } from './invite.ts';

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

describe('unpromisedSeats', () => {
  const inv = (id: string, max_uses: number | null, use_count: number, disabled = false, kind: 'orga' | 'returning' | 'normal' = 'returning') =>
    ({ id, kind, max_uses, use_count, disabled });
  it('zieht Belegte, Vorangemeldete und ungenutzte Anmeldungen ab', () => {
    const regs = [
      ...Array(12).fill({ status: 'confirmed', invite_id: 'a' }),
      { status: 'registered', invite_id: 'a' }, { status: 'registered', invite_id: 'b' },
      { status: 'expired', invite_id: 'b' }, { status: 'cancelled', invite_id: 'b' },
    ];
    expect(unpromisedSeats(37, regs, [inv('a', 9, 9), inv('b', 9, 5)])).toBe(19);
  });
  it('gesperrte Links und Vorangemeldete gelöschter Links zählen nicht', () => {
    expect(unpromisedSeats(10, [{ status: 'registered', invite_id: null }, { status: 'registered', invite_id: 'x' }], [inv('a', 5, 0, true)])).toBe(10);
  });
  it('nie unter 0', () => expect(unpromisedSeats(2, [], [inv('a', 5, 0)])).toBe(0));
  it('normale Links halten nichts fest', () => {
    const regs = [{ status: 'registered', invite_id: 'n' }, { status: 'waitlist', invite_id: 'n' }, { status: 'confirmed', invite_id: 'n' }];
    expect(unpromisedSeats(10, regs, [inv('n', 50, 3, false, 'normal'), inv('o', 2, 0, false, 'orga')])).toBe(7);
  });
});
