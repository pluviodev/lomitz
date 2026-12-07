import { describe, expect, it } from 'vitest';
import { parseRoute } from './router';

describe('parseRoute', () => {
  it('leer und #/ sind home', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('#/')).toEqual({ name: 'home' });
    expect(parseRoute('#')).toEqual({ name: 'home' });
  });
  it('unbekannt → notfound mit Pfad', () => {
    expect(parseRoute('#/gibtsnicht')).toEqual({ name: 'notfound', path: '/gibtsnicht' });
  });
  it('ignoriert abschließenden Slash', () => {
    expect(parseRoute('#/gibtsnicht/')).toEqual({ name: 'notfound', path: '/gibtsnicht' });
  });
  it('Einladung mit Code', () => {
    expect(parseRoute('#/einladung/abc123def456')).toEqual({ name: 'invite', code: 'abc123def456' });
  });
  it('Unterseiten', () => {
    expect(parseRoute('#/angaben')).toEqual({ name: 'details' });
    expect(parseRoute('#/admin/einladungen')).toEqual({ name: 'admin-invites' });
    expect(parseRoute('#/admin/zusagen/')).toEqual({ name: 'admin-admission' });
  });
  it('Einladung ohne Code → notfound', () => {
    expect(parseRoute('#/einladung/')).toEqual({ name: 'notfound', path: '/einladung' });
  });
});
