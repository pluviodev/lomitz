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
  it('Spiele-Routen', () => {
    expect(parseRoute('#/spiele')).toEqual({ name: 'games' });
    expect(parseRoute('#/spiele/neu')).toEqual({ name: 'add-game', link: null });
    expect(parseRoute('#/spiele/verknuepfen/0b0e5b7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'))
      .toEqual({ name: 'add-game', link: '0b0e5b7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b' });
  });
});
