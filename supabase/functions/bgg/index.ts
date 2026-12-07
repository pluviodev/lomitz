import { json, serve } from '../_shared/http.ts';
import { caller, service } from '../_shared/clients.ts';
import { parseSearch, parseThing, rankHits } from '../../../src/lib/core/bgg.ts';

const API = 'https://boardgamegeek.com/xmlapi2/';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

async function bgg(path: string, token: string): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 202 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * attempt));
      continue;
    }
    if (!res.ok) throw new Error(`BGG ${res.status}`);
    return await res.text();
  }
  throw new Error('BGG busy');
}

serve(async (req) => {
  if (!(await caller(req))) return json({ error: 'unauthorized' }, 401);
  const token = Deno.env.get('BGG_TOKEN');
  const body = await req.json().catch(() => ({}));

  if (body.action === 'status') return json({ available: !!token });
  if (!token) return json({ error: 'bgg_unavailable' }, 503);

  if (body.action === 'search') {
    const q = String(body.q ?? '').trim().slice(0, 80);
    if (q.length < 2) return json({ hits: [] });
    try {
      const xml = await bgg(`search?query=${encodeURIComponent(q)}&type=boardgame`, token);
      return json({ hits: rankHits(parseSearch(xml), q).slice(0, 20) });
    } catch (e) {
      console.error(e);
      return json({ error: 'bgg_unavailable' }, 503);
    }
  }

  if (body.action === 'thing') {
    const id = Number(body.bgg_id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'bad_id' }, 400);
    const { data: cached } = await service.from('games').select('*').eq('bgg_id', id).maybeSingle();
    if (cached && Date.now() - Date.parse(cached.fetched_at) < MAX_AGE_MS) return json({ game: cached });
    try {
      const [t] = parseThing(await bgg(`thing?id=${id}&stats=1`, token));
      if (!t) return json({ error: 'not_found' }, 404);
      const row = { ...t, fetched_at: new Date().toISOString() };
      const { error } = await service.from('games').upsert(row);
      if (error) throw error;
      return json({ game: row });
    } catch (e) {
      console.error(e);
      if (cached) return json({ game: cached });
      return json({ error: 'bgg_unavailable' }, 503);
    }
  }

  return json({ error: 'bad_action' }, 400);
});
