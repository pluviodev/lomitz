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
