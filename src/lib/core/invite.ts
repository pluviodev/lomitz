export type InviteCore = { disabled: boolean; max_uses: number | null; use_count: number; edition_active: boolean };
export type InviteCheck = { ok: true } | { ok: false; reason: 'missing' | 'disabled' | 'used_up' | 'inactive' };

export function validateInvite(inv: InviteCore | null): InviteCheck {
  if (!inv) return { ok: false, reason: 'missing' };
  if (inv.disabled) return { ok: false, reason: 'disabled' };
  if (!inv.edition_active) return { ok: false, reason: 'inactive' };
  if (inv.max_uses !== null && inv.use_count >= inv.max_uses) return { ok: false, reason: 'used_up' };
  return { ok: true };
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newInviteCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export type SeatInvite = { id: string; kind: 'orga' | 'returning' | 'normal'; disabled: boolean; max_uses: number | null; use_count: number };

/** Orga- und Stammgast-Links halten ihre Plätze fest; normale Links nehmen beliebig viele Vorab-Anmeldungen an. */
export const holdsSeats = (i: Pick<SeatInvite, 'kind'>) => i.kind !== 'normal';

/** Noch nicht genutzte Anmeldungen eines Links. */
export function unusedOf(i: SeatInvite): number {
  return i.max_uses === null ? 0 : Math.max(0, i.max_uses - i.use_count);
}
