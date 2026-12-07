import { describe, expect, it } from 'vitest';
import { loginErrorKind, passwordProblem, readHashSession, readTokenHash } from './auth';

describe('readTokenHash', () => {
  it('liest token_hash und type', () => {
    expect(readTokenHash('?token_hash=abc&type=magiclink')).toEqual({ tokenHash: 'abc', type: 'magiclink' });
  });
  it('type fehlt oder unbekannt → email', () => {
    expect(readTokenHash('?token_hash=abc')).toEqual({ tokenHash: 'abc', type: 'email' });
    expect(readTokenHash('?token_hash=abc&type=recovery')).toEqual({ tokenHash: 'abc', type: 'email' });
  });
  it('ohne token_hash → null', () => {
    expect(readTokenHash('')).toBeNull();
    expect(readTokenHash('?foo=1')).toBeNull();
  });
});

describe('loginErrorKind', () => {
  it('kein Fehler', () => expect(loginErrorKind(null)).toBe('none'));
  it('Netzwerk/Server weg → unreachable', () => {
    expect(loginErrorKind({ name: 'AuthRetryableFetchError', status: 0 })).toBe('unreachable');
    expect(loginErrorKind({ name: 'AuthApiError', status: 503 })).toBe('unreachable');
  });
  it('unbekannte Mail, Rate-Limit usw. → neutral', () => {
    expect(loginErrorKind({ name: 'AuthApiError', status: 422 })).toBe('neutral');
    expect(loginErrorKind({ name: 'AuthApiError', status: 429 })).toBe('neutral');
  });
});

describe('readHashSession (Standard-Mail von Supabase)', () => {
  it('liest Tokens aus dem Hash', () => {
    expect(readHashSession('#access_token=aaa&expires_in=3600&refresh_token=rrr&token_type=bearer&type=magiclink'))
      .toEqual({ kind: 'session', accessToken: 'aaa', refreshToken: 'rrr' });
  });
  it('Fehler im Hash (abgelaufener Link)', () => {
    expect(readHashSession('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'))
      .toEqual({ kind: 'error' });
  });
  it('normale Routen → null', () => {
    expect(readHashSession('#/')).toBeNull();
    expect(readHashSession('')).toBeNull();
    expect(readHashSession('#/info')).toBeNull();
  });
});

describe('passwordProblem', () => {
  it('mindestens 8 Zeichen', () => {
    expect(passwordProblem('kurz', 'kurz')).toBe('Mindestens 8 Zeichen');
  });
  it('Wiederholung muss passen', () => {
    expect(passwordProblem('langesPasswort', 'langesPasswotr')).toBe('Die beiden Passwörter sind nicht gleich');
  });
  it('ok', () => {
    expect(passwordProblem('langesPasswort', 'langesPasswort')).toBeNull();
  });
});
