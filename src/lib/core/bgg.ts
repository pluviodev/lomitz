// BGG-XML-API v2 ohne XML-Bibliothek: die Antworten sind flach und gut strukturiert.
export interface BggHit { bgg_id: number; name: string; year: number | null }
export interface BggThing {
  bgg_id: number;
  name: string;
  year: number | null;
  image_url: string | null;
  thumb_url: string | null;
  min_players: number | null;
  max_players: number | null;
  playing_time: number | null;
  weight: number | null;
}

function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? decode(m[1]) : null;
}

function items(xml: string): { head: string; body: string }[] {
  return [...xml.matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)].map((m) => ({ head: m[1], body: m[2] }));
}

function primaryName(body: string): string | null {
  const tags = [...body.matchAll(/<name\b[^>]*\/?>/g)].map((m) => m[0]);
  const primary = tags.find((t) => attr(t, 'type') === 'primary') ?? tags[0];
  return primary ? attr(primary, 'value') : null;
}

function valueOf(body: string, tag: string): number | null {
  const m = body.match(new RegExp(`<${tag}\\b[^>]*\\/?>`));
  if (!m) return null;
  const n = Number(attr(m[0], 'value'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function textOf(body: string, tag: string): string | null {
  const m = body.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
  return m ? decode(m[1].trim()) || null : null;
}

export function parseSearch(xml: string): BggHit[] {
  const seen = new Set<number>();
  const out: BggHit[] = [];
  for (const it of items(xml)) {
    const id = Number(attr(it.head, 'id'));
    const name = primaryName(it.body);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ bgg_id: id, name, year: valueOf(it.body, 'yearpublished') });
  }
  return out;
}

export function parseThing(xml: string): BggThing[] {
  return items(xml).flatMap((it) => {
    const id = Number(attr(it.head, 'id'));
    const name = primaryName(it.body);
    if (!id || !name) return [];
    const w = valueOf(it.body, 'averageweight');
    return [{
      bgg_id: id,
      name,
      year: valueOf(it.body, 'yearpublished'),
      image_url: textOf(it.body, 'image'),
      thumb_url: textOf(it.body, 'thumbnail'),
      min_players: valueOf(it.body, 'minplayers'),
      max_players: valueOf(it.body, 'maxplayers'),
      playing_time: valueOf(it.body, 'playingtime'),
      weight: w === null ? null : Math.round(w * 10) / 10,
    }];
  });
}

export function rankHits(hits: BggHit[], q: string): BggHit[] {
  const s = q.trim().toLowerCase();
  const rank = (h: BggHit) => {
    const n = h.name.toLowerCase();
    return n === s ? 0 : n.startsWith(s) ? 1 : 2;
  };
  return hits.map((h, i) => ({ h, i })).sort((a, b) => rank(a.h) - rank(b.h) || a.i - b.i).map((x) => x.h);
}
