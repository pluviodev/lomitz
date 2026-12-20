export type OtpType = 'email' | 'magiclink' | 'signup' | 'invite';
const TYPES: OtpType[] = ['email', 'magiclink', 'signup', 'invite'];

export const NEUTRAL_LOGIN_MSG =
  'Falls es zu dieser Adresse einen Account gibt, kommt gleich eine Mail mit deinem Login-Link. Nichts da? Schau unbedingt im Spam-Ordner nach (Absender: Lomitz-Orga).';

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

/** Standard-Mail von Supabase führt zurück mit #access_token=… oder #error=… (statt #/route). */
export function readHashSession(
  hash: string,
): { kind: 'session'; accessToken: string; refreshToken: string } | { kind: 'error' } | null {
  const raw = hash.replace(/^#/, '');
  if (raw.startsWith('/') || raw === '') return null;
  const p = new URLSearchParams(raw);
  const accessToken = p.get('access_token');
  const refreshToken = p.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'session', accessToken, refreshToken };
  if (p.has('error') || p.has('error_code')) return { kind: 'error' };
  return null;
}

/** Prüfung beim Festlegen eines Passworts; null = in Ordnung. */
export function passwordProblem(pw: string, repeat: string): string | null {
  if (pw.length < 8) return 'Mindestens 8 Zeichen';
  if (pw !== repeat) return 'Die beiden Passwörter sind nicht gleich';
  return null;
}
