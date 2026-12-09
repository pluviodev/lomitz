import { describe, expect, it } from 'vitest';
import { filterGames, findDuplicates, gameKey, gameMeta, gameTitle, groupGames, interestSummary, weightLabel, type Interest, type PoolGame } from './games.ts';

const base: PoolGame = {
  id: '', edition_id: 'e', registration_id: 'r', collection_id: 'col', owner_id: '', owner_name: '', bgg_id: null, free_name: null, note: '',
  created_at: '2027-01-01T00:00:00Z', bgg_name: null, year: null, thumb_url: null, image_url: null,
  min_players: null, max_players: null, playing_time: null, weight: null,
};
const g = (o: Partial<PoolGame>): PoolGame => ({ ...base, ...o });

const catanMara = g({ id: 'c1', owner_id: 'm', owner_name: 'Mara', bgg_id: 13, bgg_name: 'CATAN', min_players: 3, max_players: 4, playing_time: 120, weight: 2.3, created_at: '2027-01-02T00:00:00Z' });
const catanTobi = g({ id: 'c2', owner_id: 't', owner_name: 'Tobi', bgg_id: 13, bgg_name: 'CATAN', min_players: 3, max_players: 4, playing_time: 120, weight: 2.3, created_at: '2027-01-01T00:00:00Z' });
const azul = g({ id: 'a1', owner_id: 't', owner_name: 'Tobi', bgg_id: 230802, bgg_name: 'Azul', min_players: 2, max_players: 4, playing_time: 45, weight: 1.8 });
const frei1 = g({ id: 'f1', owner_id: 'm', owner_name: 'Mara', free_name: 'Omas  Quiz ' });
const frei2 = g({ id: 'f2', owner_id: 'x', owner_name: 'Xaver', free_name: 'omas quiz' });

describe('Titel und Schlüssel', () => {
  it('BGG-Name vor freiem Namen; Schlüssel nach BGG-ID oder normalisiertem Namen', () => {
    expect(gameTitle(catanMara)).toBe('CATAN');
    expect(gameTitle(frei1)).toBe('Omas  Quiz ');
    expect(gameKey(catanMara)).toBe('bgg:13');
    expect(gameKey(frei1)).toBe(gameKey(frei2));
  });
});

describe('groupGames / findDuplicates', () => {
  it('fasst gleiche Spiele zusammen, alphabetisch, first = früheste Eintragung', () => {
    const groups = groupGames([catanMara, azul, catanTobi, frei1, frei2]);
    expect(groups.map((x) => x.title)).toEqual(['Azul', 'CATAN', 'Omas  Quiz ']);
    expect(groups[1].first.id).toBe('c2');
    expect(groups[1].copies.map((c) => c.owner_name)).toEqual(['Tobi', 'Mara']);
  });
  it('Duplikate = Gruppen mit mehr als einem Exemplar', () => {
    expect(findDuplicates([catanMara, azul, catanTobi, frei1, frei2]).map((x) => x.key)).toEqual(['bgg:13', gameKey(frei1)]);
  });
});

describe('filterGames', () => {
  const groups = groupGames([catanMara, azul, frei1]);
  it('ohne Filter alles', () => {
    expect(filterGames(groups, { players: null, maxTime: null, maxWeight: null })).toHaveLength(3);
  });
  it('Spielerzahl, Dauer, Komplexität; Unbekanntes fällt bei gesetztem Filter raus', () => {
    expect(filterGames(groups, { players: 2, maxTime: null, maxWeight: null }).map((x) => x.title)).toEqual(['Azul']);
    expect(filterGames(groups, { players: null, maxTime: 60, maxWeight: null }).map((x) => x.title)).toEqual(['Azul']);
    expect(filterGames(groups, { players: 4, maxTime: null, maxWeight: 2.5 }).map((x) => x.title)).toEqual(['Azul', 'CATAN']);
  });
});

describe('interestSummary', () => {
  const groups = groupGames([catanMara, catanTobi]);
  const interest: Interest[] = [
    { brought_game_id: 'c1', profile_id: 'p1', kind: 'play', name: 'Lena' },
    { brought_game_id: 'c2', profile_id: 'p1', kind: 'play', name: 'Lena' },
    { brought_game_id: 'c2', profile_id: 'me', kind: 'play', name: 'Ich' },
    { brought_game_id: 'c2', profile_id: 'p2', kind: 'teach', name: 'Ole' },
  ];
  it('Namen eindeutig über alle Exemplare, mine', () => {
    expect(interestSummary(groups[0], interest, 'play', 'me')).toEqual({ names: ['Ich', 'Lena'], mine: true });
    expect(interestSummary(groups[0], interest, 'teach', 'me')).toEqual({ names: ['Ole'], mine: false });
  });
});

describe('Anzeige', () => {
  it('Komplexität und Metazeile', () => {
    expect(weightLabel(1.8)).toBe('leicht');
    expect(weightLabel(2.3)).toBe('mittel');
    expect(weightLabel(3.4)).toBe('schwer');
    expect(weightLabel(null)).toBe('');
    expect(gameMeta(catanMara)).toBe('3–4 Spieler · 120 Min · mittel');
    expect(gameMeta(g({ min_players: 2, max_players: 2 }))).toBe('2 Spieler');
    expect(gameMeta(frei1)).toBe('');
  });
});
