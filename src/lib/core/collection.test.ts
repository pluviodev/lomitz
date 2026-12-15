import { describe, expect, it } from 'vitest';
import { findInCollection, type CollectionItem } from './collection.ts';

const item = (id: string, owner: string, o: Partial<CollectionItem> = {}): CollectionItem => ({
  id, owner_id: owner, owner_name: owner.toUpperCase(), bgg_id: null, free_name: id, note: '', created_at: '2027-01-01T00:00:00Z',
  bgg_name: null, year: null, thumb_url: null, image_url: null, min_players: null, max_players: null, playing_time: null, weight: null, ...o,
});

describe('findInCollection', () => {
  it('nur in der Sammlung des Besitzers', () => {
    const items = [item('a', 'tobi', { bgg_id: 13 }), item('b', 'me', { bgg_id: 13 })];
    expect(findInCollection(items, 'me', 13)?.id).toBe('b');
    expect(findInCollection(items, 'me', 99)).toBeUndefined();
  });
});
