import { describe, expect, it } from 'vitest';
import { loginErrorKind, readTokenHash } from './auth';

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
