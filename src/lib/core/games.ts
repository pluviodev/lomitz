export interface PoolGame {
  id: string;
  edition_id: string;
  registration_id: string;
  collection_id: string;
  owner_id: string;
  owner_name: string;
  bgg_id: number | null;
  free_name: string | null;
  note: string;
  created_at: string;
  bgg_name: string | null;
  year: number | null;
  thumb_url: string | null;
  image_url: string | null;
  min_players: number | null;
  max_players: number | null;
  playing_time: number | null;
  weight: number | null;
  reg_status?: string;
}
export type InterestKind = 'play' | 'teach';
export interface Interest { brought_game_id: string; profile_id: string; kind: InterestKind; name: string }
export interface GameGroup { key: string; title: string; first: PoolGame; copies: PoolGame[] }
export interface GameFilter { players: number | null; maxTime: number | null; maxWeight: number | null }

export type Titled = { bgg_name: string | null; free_name: string | null };

export function gameTitle(g: Titled): string {
  return g.bgg_name ?? g.free_name ?? '?';
}

export function gameKey(g: PoolGame): string {
  if (g.bgg_id !== null) return `bgg:${g.bgg_id}`;
  return `name:${(g.free_name ?? '').toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

export function groupGames(pool: PoolGame[]): GameGroup[] {
  const map = new Map<string, PoolGame[]>();
  for (const g of [...pool].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const k = gameKey(g);
    map.set(k, [...(map.get(k) ?? []), g]);
  }
  return [...map.entries()]
    .map(([key, copies]) => ({ key, title: gameTitle(copies[0]), first: copies[0], copies }))
    .sort((a, b) => a.title.localeCompare(b.title, 'de', { sensitivity: 'base' }));
}

export function findDuplicates(pool: PoolGame[]): GameGroup[] {
  return groupGames(pool).filter((g) => g.copies.length > 1);
}

function matches(g: PoolGame, f: GameFilter): boolean {
  if (f.players !== null) {
    if (g.min_players === null || g.max_players === null) return false;
    if (f.players < g.min_players || f.players > g.max_players) return false;
  }
  if (f.maxTime !== null && (g.playing_time === null || g.playing_time > f.maxTime)) return false;
  if (f.maxWeight !== null && (g.weight === null || g.weight > f.maxWeight)) return false;
  return true;
}

export function filterGames(groups: GameGroup[], f: GameFilter): GameGroup[] {
  return groups.filter((gr) => matches(gr.first, f));
}

export function interestSummary(group: GameGroup, interest: Interest[], kind: InterestKind, me: string): { names: string[]; mine: boolean } {
  const ids = new Set(group.copies.map((c) => c.id));
  const rows = interest.filter((i) => i.kind === kind && ids.has(i.brought_game_id));
  const byProfile = new Map(rows.map((r) => [r.profile_id, r.name]));
  return {
    names: [...byProfile.values()].sort((a, b) => a.localeCompare(b, 'de')),
    mine: byProfile.has(me),
  };
}

export function weightLabel(w: number | null): string {
  if (w === null) return '';
  return w < 2 ? 'leicht' : w < 3 ? 'mittel' : 'schwer';
}

export function gameMeta(g: Pick<PoolGame, 'min_players' | 'max_players' | 'playing_time' | 'weight'>): string {
  const parts: string[] = [];
  if (g.min_players !== null && g.max_players !== null) {
    parts.push(g.min_players === g.max_players ? `${g.min_players} Spieler` : `${g.min_players}–${g.max_players} Spieler`);
  }
  if (g.playing_time !== null) parts.push(`${g.playing_time} Min`);
  if (g.weight !== null) parts.push(weightLabel(g.weight));
  return parts.join(' · ');
}
