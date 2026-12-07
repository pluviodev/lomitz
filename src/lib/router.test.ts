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
});
