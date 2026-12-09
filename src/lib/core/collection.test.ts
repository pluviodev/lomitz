import { describe, expect, it } from 'vitest';
import { findInCollection, othersByOwner, sortByTitle, wishSummary, type CollectionItem, type Wish } from './collection.ts';

const item = (id: string, owner: string, o: Partial<CollectionItem> = {}): CollectionItem => ({
  id, owner_id: owner, owner_name: owner.toUpperCase(), bgg_id: null, free_name: id, note: '', created_at: '2027-01-01T00:00:00Z',
  bgg_name: null, year: null, thumb_url: null, image_url: null, min_players: null, max_players: null, playing_time: null, weight: null, ...o,
});

describe('sortByTitle', () => {
  it('nach BGG-Name oder freiem Namen, Groß/klein egal', () => {
    const s = sortByTitle([item('zug', 'a'), item('x', 'a', { bgg_name: 'Azul', bgg_id: 1 }), item('bohnanza', 'a')]);
    expect(s.map((i) => i.id)).toEqual(['x', 'bohnanza', 'zug']);
  });
});

describe('othersByOwner', () => {
  it('ohne mich, nach Besitzername, Spiele sortiert', () => {
    const g = othersByOwner([item('b', 'tobi'), item('a', 'tobi'), item('c', 'mara'), item('mein', 'me')], 'me');
    expect(g.map((x) => x.owner_name)).toEqual(['MARA', 'TOBI']);
    expect(g[1].items.map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('wishSummary', () => {
  const w = (cg: string, p: string, name: string): Wish => ({ collection_game_id: cg, edition_id: 'e', profile_id: p, name });
  it('Namen sortiert, eigener Wunsch erkannt', () => {
    expect(wishSummary([w('g1', 'p2', 'Tobi'), w('g1', 'me', 'Ich'), w('g2', 'p3', 'Mara')], 'g1', 'me'))
      .toEqual({ names: ['Ich', 'Tobi'], mine: true });
    expect(wishSummary([], 'g1', 'me')).toEqual({ names: [], mine: false });
  });
});

describe('findInCollection', () => {
  it('nur in der Sammlung des Besitzers', () => {
    const items = [item('a', 'tobi', { bgg_id: 13 }), item('b', 'me', { bgg_id: 13 })];
    expect(findInCollection(items, 'me', 13)?.id).toBe('b');
    expect(findInCollection(items, 'me', 99)).toBeUndefined();
  });
});
