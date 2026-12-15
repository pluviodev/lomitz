export interface CollectionItem {
  id: string; owner_id: string; owner_name: string; bgg_id: number | null; free_name: string | null; note: string;
  created_at: string; bgg_name: string | null; year: number | null; thumb_url: string | null; image_url: string | null;
  min_players: number | null; max_players: number | null; playing_time: number | null; weight: number | null;
}
export function findInCollection(items: CollectionItem[], owner: string, bggId: number): CollectionItem | undefined {
  return items.find((i) => i.owner_id === owner && i.bgg_id === bggId);
}
