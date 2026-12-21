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

