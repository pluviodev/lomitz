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
export type SeatReg = { status: string; invite_id: string | null };

/** Orga- und Stammgast-Links halten ihre Plätze fest; normale Links nehmen beliebig viele Vorab-Anmeldungen an. */
export const holdsSeats = (i: Pick<SeatInvite, 'kind'>) => i.kind !== 'normal';

/**
 * Plätze, die noch keiner hat und die nicht freigehalten sind (wie `held_seats` in der DB): Kapazität minus
 * Reservierte/Dabei, minus Vorangemeldete/Warteliste aus Orga-/Stammgast-Links, minus deren ungenutzte Anmeldungen.
 */
export function unpromisedSeats(capacity: number, regs: SeatReg[], invites: SeatInvite[]): number {
  const held = new Set(invites.filter(holdsSeats).map((i) => i.id));
  const taken = regs.filter((r) => r.status === 'reserved' || r.status === 'confirmed').length;
  const pending = regs.filter((r) => (r.status === 'registered' || r.status === 'waitlist') && r.invite_id && held.has(r.invite_id)).length;
  const unused = invites.reduce((s, i) => s + (i.disabled || !holdsSeats(i) ? 0 : unusedOf(i)), 0);
  return Math.max(0, capacity - taken - pending - unused);
}

/** Noch nicht genutzte Anmeldungen eines Links. */
export function unusedOf(i: SeatInvite): number {
  return i.max_uses === null ? 0 : Math.max(0, i.max_uses - i.use_count);
}
