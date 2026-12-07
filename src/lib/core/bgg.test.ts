import { describe, expect, it } from 'vitest';
import { parseSearch, parseThing, rankHits } from './bgg.ts';

const SEARCH = `<?xml version="1.0" encoding="utf-8"?>
<items total="3" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item type="boardgame" id="295947">
    <name type="primary" value="Cascadia"/>
    <yearpublished value="2021" />
  </item>
  <item type="boardgame" id="400000">
    <name type="alternate" value="Cascadia Junior"/>
    <yearpublished value="2024" />
  </item>
  <item type="boardgame" id="295947">
    <name type="alternate" value="Cascadia (Dup)"/>
  </item>
  <item type="boardgame" id="12">
    <name type="primary" value="Ticket &amp; Ride: Cascadia &#039;Ed&#039;"/>
  </item>
</items>`;

const THING = `<?xml version="1.0" encoding="utf-8"?>
<items termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item type="boardgame" id="13">
    <thumbnail>https://cf.geekdo-images.com/thumb.jpg</thumbnail>
    <image>https://cf.geekdo-images.com/full.jpg</image>
    <name type="primary" sortindex="1" value="CATAN" />
    <name type="alternate" sortindex="1" value="Die Siedler von Catan" />
    <description>Trade &amp; build</description>
    <yearpublished value="1995" />
    <minplayers value="3" />
    <maxplayers value="4" />
    <playingtime value="120" />
    <minplaytime value="60" />
    <maxplaytime value="120" />
    <statistics page="1">
      <ratings>
        <usersrated value="100000" />
        <averageweight value="2.2953" />
      </ratings>
    </statistics>
  </item>
  <item type="boardgame" id="99">
    <name type="primary" value="Ohne Daten" />
    <yearpublished value="0" />
    <minplayers value="0" />
    <maxplayers value="0" />
    <playingtime value="0" />
    <statistics page="1"><ratings><averageweight value="0" /></ratings></statistics>
  </item>
</items>`;

describe('parseSearch', () => {
  it('liest IDs, Namen, Jahr; dedupliziert; dekodiert Entities', () => {
    expect(parseSearch(SEARCH)).toEqual([
      { bgg_id: 295947, name: 'Cascadia', year: 2021 },
      { bgg_id: 400000, name: 'Cascadia Junior', year: 2024 },
      { bgg_id: 12, name: "Ticket & Ride: Cascadia 'Ed'", year: null },
    ]);
  });
  it('leere oder kaputte Antwort → []', () => {
    expect(parseSearch('<items total="0"></items>')).toEqual([]);
    expect(parseSearch('Unauthorized')).toEqual([]);
  });
});

describe('parseThing', () => {
  it('liest Metadaten, primärer Name, Gewicht', () => {
    expect(parseThing(THING)[0]).toEqual({
      bgg_id: 13, name: 'CATAN', year: 1995,
      image_url: 'https://cf.geekdo-images.com/full.jpg', thumb_url: 'https://cf.geekdo-images.com/thumb.jpg',
      min_players: 3, max_players: 4, playing_time: 120, weight: 2.3,
    });
  });
  it('0-Werte werden null', () => {
    expect(parseThing(THING)[1]).toMatchObject({ year: null, min_players: null, max_players: null, playing_time: null, weight: null, image_url: null });
  });
});

describe('rankHits', () => {
  it('exakter Treffer, dann Anfang, dann Rest (stabil)', () => {
    const hits = [
      { bgg_id: 1, name: 'Mini Cascadia', year: null },
      { bgg_id: 2, name: 'Cascadia Junior', year: null },
      { bgg_id: 3, name: 'cascadia', year: null },
    ];
    expect(rankHits(hits, 'Cascadia').map((h) => h.bgg_id)).toEqual([3, 2, 1]);
  });
});
