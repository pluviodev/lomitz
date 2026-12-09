import { gameTitle, type Titled } from './games.ts';

export interface CollectionItem {
  id: string; owner_id: string; owner_name: string; bgg_id: number | null; free_name: string | null; note: string;
  created_at: string; bgg_name: string | null; year: number | null; thumb_url: string | null; image_url: string | null;
  min_players: number | null; max_players: number | null; playing_time: number | null; weight: number | null;
}
export interface Wish { collection_game_id: string; edition_id: string; profile_id: string; name: string }

export function sortByTitle<T extends Titled>(items: T[]): T[] {
  return [...items].sort((a, b) => gameTitle(a).localeCompare(gameTitle(b), 'de', { sensitivity: 'base' }));
}

export function othersByOwner(items: CollectionItem[], me: string): { owner_id: string; owner_name: string; items: CollectionItem[] }[] {
  const map = new Map<string, CollectionItem[]>();
  for (const i of items) if (i.owner_id !== me) map.set(i.owner_id, [...(map.get(i.owner_id) ?? []), i]);
  return [...map.values()]
    .map((list) => ({ owner_id: list[0].owner_id, owner_name: list[0].owner_name, items: sortByTitle(list) }))
    .sort((a, b) => a.owner_name.localeCompare(b.owner_name, 'de'));
}

export function wishSummary(wishes: Wish[], collectionId: string, me: string): { names: string[]; mine: boolean } {
  const rows = wishes.filter((w) => w.collection_game_id === collectionId);
  return { names: rows.map((w) => w.name).sort((a, b) => a.localeCompare(b, 'de')), mine: rows.some((w) => w.profile_id === me) };
}

export function findInCollection(items: CollectionItem[], owner: string, bggId: number): CollectionItem | undefined {
  return items.find((i) => i.owner_id === owner && i.bgg_id === bggId);
}
