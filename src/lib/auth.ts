export type OtpType = 'email' | 'magiclink' | 'signup' | 'invite';
const TYPES: OtpType[] = ['email', 'magiclink', 'signup', 'invite'];

export const NEUTRAL_LOGIN_MSG =
  'Falls es zu dieser Adresse einen Account gibt, kommt gleich eine Mail mit deinem Login-Link.';

export function readTokenHash(search: string): { tokenHash: string; type: OtpType } | null {
  const p = new URLSearchParams(search);
  const tokenHash = p.get('token_hash');
  if (!tokenHash) return null;
  const t = p.get('type') as OtpType | null;
  return { tokenHash, type: t && TYPES.includes(t) ? t : 'email' };
}

/** Unbekannte Mail darf sich nicht von bekannter unterscheiden (Spec §6). */
export function loginErrorKind(err: { name?: string; status?: number } | null): 'none' | 'unreachable' | 'neutral' {
  if (!err) return 'none';
  if (err.name === 'AuthRetryableFetchError' || !err.status || err.status >= 500) return 'unreachable';
  return 'neutral';
}
