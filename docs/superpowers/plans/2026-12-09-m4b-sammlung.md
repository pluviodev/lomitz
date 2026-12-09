# Meilenstein 4b – Meine Sammlung: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **jh-Vorgabe:** keine Subagents → Ausführung **inline** mit superpowers:executing-plans.

**Goal:** Jeder Account hat eine eigene Spielesammlung, die über die Jahre bleibt. Pro Wochenende hakt man an, was man mitbringt; nur das landet im Spiele-Pool. Wer will, macht seine Sammlung für andere sichtbar, und andere können sich daraus Spiele wünschen („Bring bitte … mit“).

**Architecture:** Neue Tabelle `collection_games` (gehört einer Person, ohne Ausgabe). `brought_games` verweist nur noch per `collection_id` auf ein Sammlungsspiel; `bgg_id`/`free_name`/`note` wandern in die Sammlung (eine Quelle, Verknüpfen mit BGG ändert nur eine Zeile). Sichtbarkeit über `profiles.collection_public`. Wünsche in `game_wishes` (je Ausgabe). Sichten `collection_items` (eigene + sichtbare Sammlungen mit Namen und BGG-Daten) und `collection_wishes` (Wünsche mit Namen, nur für Wünschende und Besitzer). `pool_games` wird neu gebaut und holt die Spieldaten aus der Sammlung.

**Tech Stack:** wie M1–M4. Eine Migration, keine neue Edge Function.

**Spec:** §3 „Meine Sammlung“ (jh 09.12.26): kein BGG-Import; Sichtbarkeit pro Person, Standard privat; Wünsche nur bei sichtbarer Sammlung, Besitzer entscheidet selbst.

## Global Constraints

- Alles aus M1–M4 (Look, Deutsch, Core ohne DOM, Grants ausdrücklich, Sichten nur `select`).
- **Standard: Sammlung privat** (`collection_public = false`).
- Sammlung braucht **keine Anmeldung**; Mitbringen nur mit nicht abgesagter Anmeldung der aktiven Ausgabe.
- Ein BGG-Spiel höchstens einmal pro Sammlung (Unique-Index); freie Namen dürfen doppelt sein.
- Wünschen: nur bei sichtbarer Sammlung, nicht bei eigenen Spielen, nur für die aktive Ausgabe. Wünsche sehen nur der/die Wünschende und der Besitzer.
- Sammlungsspiel löschen → fällt auch aus dem Pool (Cascade); die Seite fragt vorher nach.
- Migrationsnummer `20261209000011`.
- Zur Zeit gibt es keine echten Anmeldungen/Spiele → Migration und Frontend direkt hintereinander deployen reicht.

## Dateistruktur (neu/geändert)

```
supabase/migrations/20261209000011_collection.sql   Tabellen, Policies, Sichten, Grants, Umzug bestehender Spiele
src/lib/core/games.ts (+test)        gameTitle/gameMeta nehmen Teil-Typen; PoolGame + collection_id
src/lib/core/collection.ts (+test)   CollectionItem, Wish, sortByTitle, othersByOwner, wishSummary, findInCollection
src/lib/router.ts (+test)            + collection (/sammlung)
src/lib/data.ts                      + loadCollections, loadWishes, myCollectionPublic
src/components/Nav.svelte            + „Sammlung“
src/pages/AddGame.svelte             legt in Sammlung an, Haken „bringe ich mit“, Verknüpfen auf Sammlung
src/pages/Collection.svelte          meine Sammlung (sichtbar-Schalter, mitbringen, Wünsche) + Sammlungen der anderen
src/pages/Home.svelte                „Deine Spiele“: nicht mitbringen, Verknüpfen-Link, Link zur Sammlung
src/App.svelte                       Route
tools/setup-pool.mjs                 Testdaten über Sammlung
tests/rls/rls.test.ts                Spiele-Tests umgestellt + Sammlung/Wünsche
docs/STAND.md, Spec §5 Datenmodell
```

---

### Task 1: Datenbank – Sammlung, Wünsche, Pool umbauen (TDD gegen Supabase)

**Files:**
- Create: `supabase/migrations/20261209000011_collection.sql`
- Modify: `tests/rls/rls.test.ts`

**Interfaces:**
- Produces:
  - Tabelle `collection_games (id uuid, profile_id uuid, bgg_id int null, free_name text null, note text, created_at)`
  - Spalte `profiles.collection_public boolean default false`
  - `brought_games (id, registration_id, collection_id uuid not null, created_at)` – **ohne** `bgg_id`, `free_name`, `note`; unique `(registration_id, collection_id)`
  - Tabelle `game_wishes (collection_game_id, edition_id, profile_id, created_at)`, PK über die ersten drei
  - Sicht `collection_items (id, owner_id, owner_name, bgg_id, free_name, note, created_at, bgg_name, year, thumb_url, image_url, min_players, max_players, playing_time, weight)`
  - Sicht `collection_wishes (collection_game_id, edition_id, profile_id, name, created_at)`
  - Sicht `pool_games` wie bisher **plus** `collection_id`
  - Funktionen `owns_collection(uuid)`, `can_wish(uuid)`

- [ ] **Step 1: Tests umstellen und ergänzen**

In `tests/rls/rls.test.ts` den Block `describe('Spiele', …)` **ersetzen** durch:
```ts
describe('Spiele', () => {
  let gameId = '';
  let colId = '';
  it('Teilnehmer legt Spiel in die Sammlung und bringt es mit', async () => {
    const c = await users.participant.client.from('collection_games')
      .insert({ profile_id: users.participant.id, free_name: 'Testspiel' }).select('id').single();
    expect(c.error).toBeNull();
    colId = c.data!.id;
    const { data, error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.participant, collection_id: colId }).select('id').single();
    expect(error).toBeNull();
    gameId = data!.id;
  });
  it('… aber nicht zu fremder Anmeldung', async () => {
    const { error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.helper, collection_id: colId });
    expect(error?.code).toBe('42501');
  });
  it('… und niemand bringt ein fremdes Sammlungsspiel mit', async () => {
    const { error } = await users.helper.client.from('brought_games')
      .insert({ registration_id: regs.helper, collection_id: colId });
    expect(error?.code).toBe('42501');
  });
  it('Pool zeigt Spiel mit Namen, ohne Anmeldedetails', async () => {
    const { data } = await users.helper.client.from('pool_games').select('*').eq('edition_id', editionId);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ id: gameId, collection_id: colId, owner_name: 'Test Teilnehmer', free_name: 'Testspiel' });
    expect(Object.keys(data![0])).not.toContain('answers');
  });
  it('Interesse nur für sich selbst', async () => {
    const ok = await users.helper.client.from('game_interest')
      .insert({ brought_game_id: gameId, profile_id: users.helper.id, kind: 'play' });
    expect(ok.error).toBeNull();
    const bad = await users.helper.client.from('game_interest')
      .insert({ brought_game_id: gameId, profile_id: users.participant.id, kind: 'play' });
    expect(bad.error?.code).toBe('42501');
    const { data } = await users.participant.client.from('pool_interest').select('name, kind').eq('brought_game_id', gameId);
    expect(data).toEqual([{ name: 'Test helper', kind: 'play' }]);
  });
  it('fremdes Spiel nicht löschbar', async () => {
    const { data } = await users.helper.client.from('brought_games').delete().eq('id', gameId).select('id');
    expect(data ?? []).toHaveLength(0);
  });
  it('anonym sieht keinen Pool und keine Sammlung', async () => {
    expect((await anon.from('pool_games').select('id')).data ?? []).toHaveLength(0);
    expect((await anon.from('collection_items').select('id')).data ?? []).toHaveLength(0);
  });
});
```

Am Dateiende anhängen:
```ts
describe('Sammlung und Wünsche', () => {
  let colId = '';
  let activeId = '';
  beforeAll(async () => {
    const { data: ed } = await service.from('editions').select('id').eq('is_active', true).single();
    activeId = ed!.id;
    const c = await service.from('collection_games')
      .insert({ profile_id: users.participant.id, free_name: 'Heimspiel' }).select('id').single();
    if (c.error) throw c.error;
    colId = c.data.id;
  });
  const wish = (who: 'participant' | 'helper', edition = activeId) =>
    users[who].client.from('game_wishes').insert({ collection_game_id: colId, edition_id: edition, profile_id: users[who].id });

  it('privat: andere sehen sie weder in der Tabelle noch in der Sicht', async () => {
    expect((await users.helper.client.from('collection_games').select('id').eq('id', colId)).data ?? []).toHaveLength(0);
    expect((await users.helper.client.from('collection_items').select('id').eq('id', colId)).data ?? []).toHaveLength(0);
    expect((await users.participant.client.from('collection_items').select('id').eq('id', colId)).data).toHaveLength(1);
  });
  it('privat: wünschen geht nicht', async () => {
    expect((await wish('helper')).error?.code).toBe('42501');
  });
  it('sichtbar: andere sehen sie und dürfen sich etwas wünschen', async () => {
    const u = await users.participant.client.from('profiles').update({ collection_public: true }).eq('id', users.participant.id).select('id');
    expect(u.data).toHaveLength(1);
    const v = await users.helper.client.from('collection_items').select('owner_name').eq('id', colId);
    expect(v.data).toEqual([{ owner_name: 'Test Teilnehmer' }]);
    expect((await wish('helper')).error).toBeNull();
  });
  it('eigene Spiele und alte Ausgaben kann man sich nicht wünschen', async () => {
    expect((await wish('participant')).error?.code).toBe('42501');
    expect((await wish('helper', editionId)).error?.code).toBe('42501');
  });
  it('Besitzer und Wünschender sehen den Wunsch, Dritte nicht', async () => {
    const o = await users.participant.client.from('collection_wishes').select('profile_id, name').eq('collection_game_id', colId);
    expect(o.data).toEqual([{ profile_id: users.helper.id, name: 'Test helper' }]);
    expect((await users.helper.client.from('collection_wishes').select('profile_id').eq('collection_game_id', colId)).data).toHaveLength(1);
    expect((await users.admin.client.from('collection_wishes').select('profile_id').eq('collection_game_id', colId)).data ?? []).toHaveLength(0);
    expect((await users.admin.client.from('game_wishes').select('profile_id').eq('collection_game_id', colId)).data ?? []).toHaveLength(0);
  });
  it('fremde Sammlung nicht änderbar oder löschbar', async () => {
    const u = await users.helper.client.from('collection_games').update({ free_name: 'gehackt' }).eq('id', colId).select('id');
    const d = await users.helper.client.from('collection_games').delete().eq('id', colId).select('id');
    expect(u.data ?? []).toHaveLength(0);
    expect(d.data ?? []).toHaveLength(0);
  });
  it('ein BGG-Spiel nur einmal pro Sammlung', async () => {
    await service.from('games').upsert({ bgg_id: 9_999_001, name: 'RLS-Testspiel' });
    const a = await users.participant.client.from('collection_games').insert({ profile_id: users.participant.id, bgg_id: 9_999_001 });
    const b = await users.participant.client.from('collection_games').insert({ profile_id: users.participant.id, bgg_id: 9_999_001 });
    expect(a.error).toBeNull();
    expect(b.error?.code).toBe('23505');
    await service.from('collection_games').delete().eq('bgg_id', 9_999_001);
    await service.from('games').delete().eq('bgg_id', 9_999_001);
  });
});
```
(`beforeAll` ist schon importiert. Aufräumen: Testnutzer werden in `afterAll` gelöscht → Sammlung und Wünsche fallen per Cascade weg.)

- [ ] **Step 2: Run** `npm run test:rls` → Spiele- und Sammlungs-Tests FAIL (Tabelle `collection_games` fehlt).

- [ ] **Step 3: Migration**

`supabase/migrations/20261209000011_collection.sql`:
```sql
-- Meine Sammlung (Spec §3, jh 09.12.26): eigene Spiele über die Jahre, Mitbringen daraus, Wünsche.

alter table public.profiles add column collection_public boolean not null default false;

create table public.collection_games (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  bgg_id int references public.games(bgg_id),
  free_name text,
  note text not null default '',
  created_at timestamptz not null default now(),
  check (bgg_id is not null or nullif(trim(free_name), '') is not null)
);
create index on public.collection_games (profile_id);
create unique index collection_games_one_bgg on public.collection_games (profile_id, bgg_id) where bgg_id is not null;

-- Bestehende mitgebrachte Spiele in die Sammlung ihrer Besitzer umziehen
alter table public.brought_games add column collection_id uuid references public.collection_games(id) on delete cascade;
do $$
declare b record; cid uuid;
begin
  for b in select bg.id, bg.bgg_id, bg.free_name, bg.note, bg.created_at, r.profile_id
           from public.brought_games bg join public.registrations r on r.id = bg.registration_id loop
    cid := null;
    if b.bgg_id is not null then
      select id into cid from public.collection_games where profile_id = b.profile_id and bgg_id = b.bgg_id;
    end if;
    if cid is null then
      insert into public.collection_games (profile_id, bgg_id, free_name, note, created_at)
      values (b.profile_id, b.bgg_id, b.free_name, b.note, b.created_at) returning id into cid;
    end if;
    update public.brought_games set collection_id = cid where id = b.id;
  end loop;
end $$;

drop view public.pool_games;
-- Doppelte Mitbringe-Zeilen (gleiches BGG-Spiel 2× bei einer Person) zusammenfassen
delete from public.brought_games a using public.brought_games b
  where a.registration_id = b.registration_id and a.collection_id = b.collection_id and a.created_at > b.created_at;
alter table public.brought_games alter column collection_id set not null;
alter table public.brought_games drop column bgg_id, drop column free_name, drop column note;
alter table public.brought_games add constraint brought_games_once unique (registration_id, collection_id);

create table public.game_wishes (
  collection_game_id uuid not null references public.collection_games(id) on delete cascade,
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_game_id, edition_id, profile_id)
);

create function public.owns_collection(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.collection_games where id = c and profile_id = auth.uid())
$$;

create function public.can_wish(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.collection_games cg join public.profiles p on p.id = cg.profile_id
    where cg.id = c and p.collection_public and cg.profile_id <> auth.uid())
$$;

alter table public.collection_games enable row level security;
alter table public.game_wishes enable row level security;

-- Sammlung: Tabelle nur eigene Zeilen; andere sehen sichtbare Sammlungen über die Sicht collection_items
create policy cg_own on public.collection_games for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Mitbringen: eigene Anmeldung UND eigenes Sammlungsspiel
drop policy bg_insert on public.brought_games;
drop policy bg_update on public.brought_games;
create policy bg_insert on public.brought_games for insert to authenticated
  with check (public.owns_registration(registration_id) and public.owns_collection(collection_id));
create policy bg_update on public.brought_games for update to authenticated
  using (public.owns_registration(registration_id))
  with check (public.owns_registration(registration_id) and public.owns_collection(collection_id));

-- Wünsche: nur bei sichtbarer fremder Sammlung, nur aktive Ausgabe; sehen nur Wünschende + Besitzer
create policy gw_read on public.game_wishes for select to authenticated
  using (profile_id = auth.uid() or public.owns_collection(collection_game_id));
create policy gw_insert on public.game_wishes for insert to authenticated
  with check (profile_id = auth.uid() and public.can_wish(collection_game_id)
              and exists (select 1 from public.editions e where e.id = edition_id and e.is_active));
create policy gw_delete on public.game_wishes for delete to authenticated
  using (profile_id = auth.uid());

-- Sichten (Eigentümerrechte → filtern selbst)
create view public.collection_items as
  select cg.id, cg.profile_id as owner_id, p.name as owner_name, cg.bgg_id, cg.free_name, cg.note, cg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url, g.min_players, g.max_players, g.playing_time, g.weight
  from public.collection_games cg
  join public.profiles p on p.id = cg.profile_id
  left join public.games g on g.bgg_id = cg.bgg_id
  where auth.uid() is not null and (cg.profile_id = auth.uid() or p.collection_public);

create view public.collection_wishes as
  select gw.collection_game_id, gw.edition_id, gw.profile_id, p.name, gw.created_at
  from public.game_wishes gw
  join public.profiles p on p.id = gw.profile_id
  join public.collection_games cg on cg.id = gw.collection_game_id
  where gw.profile_id = auth.uid() or cg.profile_id = auth.uid();

create view public.pool_games as
  select bg.id, r.edition_id, bg.registration_id, bg.collection_id, r.profile_id as owner_id, p.name as owner_name,
         cg.bgg_id, cg.free_name, cg.note, bg.created_at,
         g.name as bgg_name, g.year, g.thumb_url, g.image_url,
         g.min_players, g.max_players, g.playing_time, g.weight
  from public.brought_games bg
  join public.registrations r on r.id = bg.registration_id
  join public.profiles p on p.id = r.profile_id
  join public.collection_games cg on cg.id = bg.collection_id
  left join public.games g on g.bgg_id = cg.bgg_id
  where r.status <> 'cancelled';

-- Rechte ausdrücklich (Sichten nur select)
grant select, insert, update, delete on public.collection_games, public.game_wishes to authenticated;
grant all on public.collection_games, public.game_wishes to service_role;
revoke all on public.collection_games, public.game_wishes, public.collection_items, public.collection_wishes, public.pool_games from anon;
grant select on public.collection_items, public.collection_wishes, public.pool_games to authenticated, service_role;
```

- [ ] **Step 4: Anwenden und testen**
```bash
npx supabase db push --remote --yes
npm run test:rls
```
Expected: alle grün. Hinweis: Ab hier ist der Live-Client bis Task 6 inkompatibel (Spiele eintragen schreibt noch `free_name` in `brought_games`) – es gibt aber noch keine echten Nutzer.

- [ ] **Step 5: Commit** `git add supabase/migrations tests/rls && git commit -m "DB: Sammlung, Wünsche, Pool über Sammlung"`

---

### Task 2: Core – Sammlungs-Logik

**Files:**
- Modify: `src/lib/core/games.ts`, `src/lib/core/games.test.ts`
- Create: `src/lib/core/collection.ts`, `src/lib/core/collection.test.ts`

**Interfaces:**
- Produces:
  - `PoolGame` + `collection_id: string`
  - `type Titled = { bgg_name: string | null; free_name: string | null }`, `gameTitle(g: Titled): string`
  - `gameMeta(g: Pick<PoolGame, 'min_players' | 'max_players' | 'playing_time' | 'weight'>): string`
  - `interface CollectionItem { id: string; owner_id: string; owner_name: string; bgg_id: number | null; free_name: string | null; note: string; created_at: string; bgg_name: string | null; year: number | null; thumb_url: string | null; image_url: string | null; min_players: number | null; max_players: number | null; playing_time: number | null; weight: number | null }`
  - `interface Wish { collection_game_id: string; edition_id: string; profile_id: string; name: string }`
  - `sortByTitle<T extends Titled>(items: T[]): T[]`
  - `othersByOwner(items: CollectionItem[], me: string): { owner_id: string; owner_name: string; items: CollectionItem[] }[]`
  - `wishSummary(wishes: Wish[], collectionId: string, me: string): { names: string[]; mine: boolean }`
  - `findInCollection(items: CollectionItem[], owner: string, bggId: number): CollectionItem | undefined`

- [ ] **Step 1: Failing tests**

`src/lib/core/collection.test.ts`:
```ts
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
```

- [ ] **Step 2: Run** `npx vitest run src/lib/core/collection.test.ts` → FAIL

- [ ] **Step 3: Implementation**

In `src/lib/core/games.ts`:
- `PoolGame`: nach `registration_id: string;` die Zeile `collection_id: string;` einfügen.
- `gameTitle` ersetzen durch:
```ts
export type Titled = { bgg_name: string | null; free_name: string | null };

export function gameTitle(g: Titled): string {
  return g.bgg_name ?? g.free_name ?? '?';
}
```
- Signatur von `gameMeta` ändern zu `export function gameMeta(g: Pick<PoolGame, 'min_players' | 'max_players' | 'playing_time' | 'weight'>): string {` (Rumpf bleibt).
- In `src/lib/core/games.test.ts` im Objekt `base` nach `registration_id: 'r',` ergänzen: `collection_id: 'col',` (sonst passt der Typ nicht).

`src/lib/core/collection.ts`:
```ts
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
```

- [ ] **Step 4: Run** `npm test` → alle grün; `npm run check` zeigt jetzt Fehler in `AddGame`/`Home` nur, falls dort `PoolGame` neu erzeugt wird (wird es nicht) → 0 Fehler erwartet.
- [ ] **Step 5: Commit** `git add src/lib/core && git commit -m "Core: Sammlung sortieren, gruppieren, Wünsche"`

---

### Task 3: Router, Daten, Navigation

**Files:**
- Modify: `src/lib/router.ts`, `src/lib/router.test.ts`, `src/lib/data.ts`, `src/components/Nav.svelte`

**Interfaces:**
- Produces: Route `{ name: 'collection' }` für `/sammlung`; `loadCollections(): Promise<CollectionItem[]>`, `loadWishes(editionId: string): Promise<Wish[]>`, `myCollectionPublic(): Promise<boolean>`

- [ ] **Step 1: Failing test** – an `src/lib/router.test.ts` anhängen:
```ts
describe('Sammlung', () => {
  it('/sammlung', () => expect(parseRoute('#/sammlung')).toEqual({ name: 'collection' }));
});
```
Run `npx vitest run src/lib/router.test.ts` → FAIL.

- [ ] **Step 2: Router** – `Route` um `| { name: 'collection' }` ergänzen, in `FIXED`: `'/sammlung': { name: 'collection' },`. Run → PASS.

- [ ] **Step 3: Daten** – in `src/lib/data.ts` Import `import type { CollectionItem, Wish } from './core/collection.ts';` und anhängen:
```ts
export async function loadCollections(): Promise<CollectionItem[]> {
  const { data, error } = await supabase.from('collection_items').select('*');
  if (error) throw error;
  return (data ?? []) as CollectionItem[];
}

export async function loadWishes(editionId: string): Promise<Wish[]> {
  const { data, error } = await supabase.from('collection_wishes').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as Wish[];
}

export async function myCollectionPublic(): Promise<boolean> {
  const { data: u } = await supabase.auth.getUser();
  const { data } = await supabase.from('profiles').select('collection_public').eq('id', u.user!.id).single();
  return !!data?.collection_public;
}
```

- [ ] **Step 4: Navigation** – in `src/components/Nav.svelte` nach dem Eintrag `games` einfügen:
```ts
    { id: 'collection', href: '#/sammlung', label: 'Sammlung' },
```

- [ ] **Step 5: Prüfen + Commit** `npm run check && npm test` → grün. `git add src && git commit -m "Route, Daten und Navigation für die Sammlung"`

---

### Task 4: Spiel eintragen = in die Sammlung (+ mitbringen)

**Files:**
- Modify: `src/pages/AddGame.svelte` (Script und Markup ersetzen, Styles ergänzen)

**Interfaces:**
- Consumes: `loadCollections`, `findInCollection`, `loadPool`, `myRegistration`, `auth.profile.id`
- Verhalten: Hinzufügen geht **ohne Anmeldung**. Ist man angemeldet (nicht abgesagt), steht ein Haken „Bringe ich zu {Titel} mit“ (Standard an). Gibt es das BGG-Spiel schon in der eigenen Sammlung, wird kein zweites angelegt. `link` ist jetzt die **Sammlungs-ID**; Verknüpfen ändert `collection_games`. Danach geht es zu `#/sammlung`.

- [ ] **Step 1: Script ersetzen** (`<script>`-Block komplett):
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, loadCollections, loadPool, myRegistration, type Edition, type Registration } from '../lib/data';
  import type { BggHit } from '../lib/core/bgg.ts';
  import type { PoolGame } from '../lib/core/games.ts';
  import { findInCollection, type CollectionItem } from '../lib/core/collection.ts';

  let { link }: { link: string | null } = $props();

  let edition = $state<Edition | null>(null);
  let reg = $state<Registration | null>(null);
  let pool = $state<PoolGame[]>([]);
  let items = $state<CollectionItem[]>([]);
  let ready = $state(false);
  let bggAvailable = $state(false);
  let q = $state('');
  let hits = $state<BggHit[]>([]);
  let searching = $state(false);
  let notice = $state<string | null>(null);
  let freeName = $state('');
  let saving = $state(false);
  let bring = $state(true);

  const UNAVAILABLE = 'BoardGameGeek ist gerade nicht erreichbar – trag das Spiel unten einfach mit Namen ein.';
  const me = $derived(auth.profile?.id ?? '');
  const canBring = $derived(!!reg && reg.status !== 'cancelled');

  onMount(async () => {
    edition = await activeEdition();
    reg = await myRegistration(edition.id);
    pool = await loadPool(edition.id);
    items = await loadCollections();
    const st = await callFunction<{ available?: boolean }>('bgg', { action: 'status' }).catch(() => ({ available: false }));
    bggAvailable = !!st.available;
    ready = true;
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const term = q.trim();
    clearTimeout(timer);
    if (!bggAvailable || term.length < 2) { hits = []; return; }
    timer = setTimeout(() => search(term), 400);
  });

  async function search(term: string) {
    searching = true;
    notice = null;
    try {
      const r = await callFunction<{ hits?: BggHit[]; error?: string }>('bgg', { action: 'search', q: term });
      if (term !== q.trim()) return;
      if (r.error) notice = UNAVAILABLE;
      hits = r.hits ?? [];
    } catch {
      notice = UNAVAILABLE;
    } finally {
      searching = false;
    }
  }

  const owners = (id: number) => pool.filter((g) => g.bgg_id === id).map((g) => g.owner_name);
  const inMine = (id: number) => !!findInCollection(items, me, id);

  async function addToCollection(row: { bgg_id: number } | { free_name: string }): Promise<string | null> {
    if ('bgg_id' in row) {
      const ex = findInCollection(items, me, row.bgg_id);
      if (ex) return ex.id;
    }
    const { data, error } = await supabase.from('collection_games').insert({ profile_id: me, ...row }).select('id').single();
    return error ? null : (data.id as string);
  }

  async function finish(collectionId: string | null) {
    if (!collectionId) { saving = false; notice = 'Speichern hat nicht geklappt.'; return; }
    if (canBring && bring && !pool.some((g) => g.collection_id === collectionId)) {
      const { error } = await supabase.from('brought_games').insert({ registration_id: reg!.id, collection_id: collectionId });
      if (error) { saving = false; notice = 'In der Sammlung ist es, aber Mitbringen hat nicht geklappt.'; return; }
    }
    saving = false;
    location.hash = '#/sammlung';
  }

  async function pick(h: BggHit) {
    saving = true;
    notice = null;
    const r = await callFunction<{ game?: unknown; error?: string }>('bgg', { action: 'thing', bgg_id: h.bgg_id })
      .catch(() => ({ error: 'x' }));
    if (r.error) { saving = false; notice = UNAVAILABLE; return; }
    if (link) {
      const { error } = await supabase.from('collection_games').update({ bgg_id: h.bgg_id, free_name: null }).eq('id', link);
      saving = false;
      if (error) { notice = error.code === '23505' ? 'Dieses Spiel ist schon in deiner Sammlung.' : 'Speichern hat nicht geklappt.'; return; }
      location.hash = '#/sammlung';
      return;
    }
    await finish(await addToCollection({ bgg_id: h.bgg_id }));
  }

  async function addFree(e: SubmitEvent) {
    e.preventDefault();
    const name = freeName.trim().slice(0, 120);
    if (!name) return;
    saving = true;
    await finish(await addToCollection({ free_name: name }));
  }
</script>
```

- [ ] **Step 2: Markup ersetzen** (alles zwischen `</script>` und `<style>`):
```svelte
<Nav active="collection" />
<main class="page">
  <h1 class="h-display">{link ? 'Mit BGG verknüpfen' : 'Spiel hinzufügen'}</h1>
  {#if !ready}
    <p>Lädt …</p>
  {:else}
    {#if !link}
      <p class="expl">Das Spiel kommt in deine Sammlung und bleibt dort auch für die nächsten Jahre.</p>
      {#if canBring}
        <label class="check"><input type="checkbox" bind:checked={bring} /> Bringe ich zu {edition?.title} mit</label>
      {/if}
    {/if}
    {#if bggAvailable}
      <label class="label" for="q">Bei BoardGameGeek suchen</label>
      <input id="q" class="input" placeholder="z. B. Cascadia" autocomplete="off" bind:value={q} />
      {#if searching}<p class="muted">Suche …</p>{/if}
      <ul class="hits">
        {#each hits as h (h.bgg_id)}
          {@const o = owners(h.bgg_id)}
          <li>
            <button class="hit" disabled={saving} onclick={() => pick(h)}>
              <b>{h.name}</b>{#if h.year} <span class="muted">({h.year})</span>{/if}
              {#if inMine(h.bgg_id)}<span class="tag">in deiner Sammlung</span>{/if}
              {#if o.length}<span class="tag lime">schon da: {o.join(', ')}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="notice">Die Suche bei BoardGameGeek ist noch nicht freigeschaltet. Trag dein Spiel einfach mit Namen ein – verknüpfen kannst du es später.</p>
    {/if}
    {#if notice}<p class="err" role="alert">{notice}</p>{/if}

    {#if !link}
      <h2>{bggAvailable ? 'Nicht gefunden?' : 'Mit Namen eintragen'}</h2>
      <form class="free" onsubmit={addFree}>
        <input class="input" placeholder="Name des Spiels" bind:value={freeName} />
        <button class="btn" type="submit" disabled={saving || !freeName.trim()}>Hinzufügen</button>
      </form>
    {/if}
  {/if}
</main>
```
Styles ergänzen:
```css
  .expl { max-width: 560px; margin: 0 0 10px; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 700; margin: 0 0 18px; }
  .check input { width: 20px; height: 20px; accent-color: var(--ink); }
```

- [ ] **Step 3: Prüfen** `npm run check` → 0 Fehler. (Sichtprüfung zusammen mit Task 5.)
- [ ] **Step 4: Commit** `git add src && git commit -m "Spiel eintragen legt in der Sammlung an, Mitbringen per Haken"`

---

### Task 5: Seite „Sammlung“ (meine + die der anderen, Wünsche)

**Files:**
- Create: `src/pages/Collection.svelte`
- Modify: `src/App.svelte`, `tools/setup-pool.mjs`

**Interfaces:**
- Consumes: `loadCollections`, `loadPool`, `loadWishes`, `myCollectionPublic`, `myRegistration`, `activeEdition`, `sortByTitle`, `othersByOwner`, `wishSummary`, `gameTitle`, `gameMeta`

- [ ] **Step 1: Seite**

`src/pages/Collection.svelte`:
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadCollections, loadPool, loadWishes, myCollectionPublic, myRegistration, type Edition, type Registration } from '../lib/data';
  import { othersByOwner, sortByTitle, wishSummary, type CollectionItem, type Wish } from '../lib/core/collection.ts';
  import { gameMeta, gameTitle, type PoolGame } from '../lib/core/games.ts';

  let edition = $state<Edition | null>(null);
  let reg = $state<Registration | null>(null);
  let items = $state<CollectionItem[]>([]);
  let pool = $state<PoolGame[]>([]);
  let wishes = $state<Wish[]>([]);
  let isPublic = $state(false);
  let confirmDel = $state<string | null>(null);
  let loaded = $state(false);

  const me = $derived(auth.profile?.id ?? '');
  const mine = $derived(sortByTitle(items.filter((i) => i.owner_id === me)));
  const others = $derived(othersByOwner(items, me));
  const canBring = $derived(!!reg && reg.status !== 'cancelled');
  const broughtRow = (cid: string) => pool.find((g) => g.collection_id === cid) ?? null;

  onMount(async () => {
    edition = await activeEdition();
    reg = await myRegistration(edition.id);
    isPublic = await myCollectionPublic();
    await load();
    loaded = true;
  });

  async function load() {
    [items, pool, wishes] = await Promise.all([loadCollections(), loadPool(edition!.id), loadWishes(edition!.id)]);
  }

  async function setPublic(v: boolean) {
    const { error } = await supabase.from('profiles').update({ collection_public: v }).eq('id', me);
    if (!error) isPublic = v;
  }

  async function toggleBring(i: CollectionItem) {
    const b = broughtRow(i.id);
    if (b) await supabase.from('brought_games').delete().eq('id', b.id);
    else await supabase.from('brought_games').insert({ registration_id: reg!.id, collection_id: i.id });
    await load();
  }

  async function remove(i: CollectionItem) {
    await supabase.from('collection_games').delete().eq('id', i.id);
    confirmDel = null;
    await load();
  }

  async function toggleWish(i: CollectionItem) {
    if (wishSummary(wishes, i.id, me).mine) {
      await supabase.from('game_wishes').delete().eq('collection_game_id', i.id).eq('edition_id', edition!.id).eq('profile_id', me);
    } else {
      await supabase.from('game_wishes').insert({ collection_game_id: i.id, edition_id: edition!.id, profile_id: me });
    }
    wishes = await loadWishes(edition!.id);
  }
</script>

<Nav active="collection" />
<main class="page">
  <h1 class="h-display">Sammlung</h1>
  <a class="add" href="#/spiele/neu">+ Spiel hinzufügen</a>

  <label class="switch">
    <input type="checkbox" checked={isPublic} onchange={(e) => setPublic(e.currentTarget.checked)} />
    <span><b>Für andere sichtbar</b><br />Dann sehen alle mit Login deine Sammlung und können sich Spiele von dir wünschen.</span>
  </label>

  <h2>Meine Spiele ({mine.length})</h2>
  {#if loaded && !mine.length}<p class="muted">Noch leer. Füg deine Spiele hinzu – sie bleiben auch für nächstes Jahr.</p>{/if}
  {#each mine as i (i.id)}
    {@const w = wishSummary(wishes, i.id, me)}
    {@const b = broughtRow(i.id)}
    <div class="game">
      <div class="info">
        <b>{gameTitle(i)}</b>{#if i.year} <span class="muted">{i.year}</span>{/if}
        {#if gameMeta(i)}<div class="meta">{gameMeta(i)}</div>{/if}
        {#if w.names.length}<div class="wish">Wünschen sich: {w.names.join(', ')}</div>{/if}
      </div>
      <div class="acts">
        {#if canBring}
          <label class="bring" class:on={!!b}><input type="checkbox" checked={!!b} onchange={() => toggleBring(i)} /> bringe ich mit</label>
        {/if}
        {#if !i.bgg_id}<a href={`#/spiele/verknuepfen/${i.id}`}>mit BGG verknüpfen</a>{/if}
        {#if confirmDel === i.id}
          <span class="really">Aus der Sammlung löschen?{b ? ' Es fällt auch aus dem Spiele-Pool.' : ''}
            <button class="lnk" onclick={() => remove(i)}>Ja</button>
            <button class="lnk" onclick={() => (confirmDel = null)}>Nein</button></span>
        {:else}
          <button class="lnk" onclick={() => (confirmDel = i.id)}>löschen</button>
        {/if}
      </div>
    </div>
  {/each}
  {#if loaded && !canBring && mine.length}
    <p class="muted">Mitbringen kannst du, sobald du für {edition?.title} angemeldet bist.</p>
  {/if}

  <h2>Sammlungen der anderen</h2>
  {#each others as o (o.owner_id)}
    <h3 class="owner">{o.owner_name} <span class="muted">· {o.items.length} Spiele</span></h3>
    {#each o.items as i (i.id)}
      {@const w = wishSummary(wishes, i.id, me)}
      <div class="game">
        <div class="info">
          <b>{gameTitle(i)}</b>{#if i.year} <span class="muted">{i.year}</span>{/if}
          {#if gameMeta(i)}<div class="meta">{gameMeta(i)}</div>{/if}
        </div>
        <div class="acts">
          {#if broughtRow(i.id)}
            <span class="tag lime">bringt {o.owner_name} mit</span>
          {:else}
            <button class="pill" class:on={w.mine} aria-pressed={w.mine} onclick={() => toggleWish(i)}>
              {w.mine ? 'Gewünscht ✓' : 'Wünsch ich mir'}
            </button>
          {/if}
        </div>
      </div>
    {/each}
  {:else}
    <p class="muted">Noch hat niemand seine Sammlung sichtbar gemacht.</p>
  {/each}
</main>

<style>
  .add { display: block; max-width: 680px; border: 2.5px dashed var(--ink); padding: 12px; text-align: center; font-weight: 800; font-size: 13px; text-transform: uppercase; border-radius: 4px; text-decoration: none; margin-bottom: 16px; }
  .switch { display: flex; gap: 10px; align-items: flex-start; max-width: 680px; padding: 12px; background: rgba(207, 232, 74, .35); font-size: 14px; cursor: pointer; }
  .switch input { width: 22px; height: 22px; accent-color: var(--ink); flex: none; margin: 0; }
  .game { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 10px 0; border-top: 2px solid var(--ink); max-width: 680px; }
  .info b { font-weight: 800; font-size: 17px; }
  .meta, .wish { font-size: 13px; opacity: .75; }
  .wish { opacity: 1; font-weight: 700; }
  .acts { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; font-size: 13px; }
  .bring { display: flex; gap: 6px; align-items: center; font-weight: 800; border: 2px solid var(--ink); padding: 5px 10px; border-radius: 4px; cursor: pointer; }
  .bring.on { background: var(--lime); }
  .bring input { width: 18px; height: 18px; accent-color: var(--ink); margin: 0; }
  .owner { font-weight: 900; text-transform: uppercase; font-size: 16px; margin: 22px 0 6px; }
  .pill { border: 2px solid var(--ink); background: #fff; border-radius: 999px; padding: 6px 12px; font-weight: 800; font-size: 12px; cursor: pointer; }
  .pill.on { background: var(--ink); color: #fff; }
  .lnk { background: none; border: 0; padding: 0; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
  .really { font-weight: 600; }
  .muted { opacity: .65; font-size: 14px; }
</style>
```

- [ ] **Step 2: App** – Import `import Collection from './pages/Collection.svelte';`, Zweig nach `add-game`:
```svelte
{:else if route.name === 'collection'}
  <Collection />
```

- [ ] **Step 3: Testdaten-Skript** `tools/setup-pool.mjs` – den Block `const { data: bg } = await svc.from('brought_games').insert([...]).select('id, bgg_id');` ersetzen durch:
```js
  const col = async (profile_id, row) => (await svc.from('collection_games').insert({ profile_id, ...row }).select('id').single()).data.id;
  await svc.from('profiles').update({ collection_public: true }).in('id', [mara, tobi]);
  const entries = [
    [rm, await col(mara, { bgg_id: 13 }), 13], [rm, await col(mara, { bgg_id: 230802 }), 230802],
    [rt, await col(tobi, { bgg_id: 13 }), 13], [rt, await col(tobi, { free_name: 'Omas Quiz' }), null],
    [rme, await col(me, { free_name: 'Werwölfe' }), null],
  ];
  await col(tobi, { free_name: 'Tobis Zuhause-Spiel' });
  await col(me, { free_name: 'Nur in meiner Sammlung' });
  const { data: bg } = await svc.from('brought_games')
    .insert(entries.map(([registration_id, collection_id]) => ({ registration_id, collection_id }))).select('id, collection_id');
  const azulCol = entries.find((e) => e[2] === 230802)[1];
  const azul = bg.find((b) => b.collection_id === azulCol).id;
```
(Die folgende `game_interest`-Zeile bleibt; Aufräumen löscht die Nutzer → Sammlung per Cascade. `games.delete` am Ende bleibt.)

- [ ] **Step 4: Prüfen** `npm run check`; Dev-Server `npx vite --port 5199 --strictPort` im Hintergrund, dann als `participant` mit `tools/setup-pool.mjs`:
  - `#/sammlung` → „Meine Spiele (2)“: Werwölfe mit Haken „bringe ich mit“ an, „Nur in meiner Sammlung“ ohne Haken; unten „Sammlungen der anderen“: MARA (Catan, Azul – „bringt Mara mit“), TOBI (inkl. „Tobis Zuhause-Spiel“ mit Knopf „Wünsch ich mir“).
  - `#/spiele/neu` → Haken „Bringe ich zu Lomitz 2027 mit“ sichtbar.
  - `#/spiele` → Pool unverändert (Catan 2×, Azul, Omas Quiz, Werwölfe).
- [ ] **Step 5: Commit** `git add src tools && git commit -m "Sammlung: eigene Spiele, mitbringen, sichtbar schalten, Wünsche"`

---

### Task 6: „Mein Lomitz“ anpassen

**Files:**
- Modify: `src/pages/Home.svelte`

- [ ] **Step 1:** Im Abschnitt „Deine Spiele“:
  - Link `#/spiele/verknuepfen/${g.id}` → `#/spiele/verknuepfen/${g.collection_id}`
  - Knopftext `entfernen` → `nicht mitbringen` (Funktion `removeGame` löscht weiter nur die `brought_games`-Zeile; das Spiel bleibt in der Sammlung)
  - Leertext `Noch keine Spiele eingetragen.` → `Du bringst noch keine Spiele mit.`
  - Unter dem `+ Spiel eintragen`-Link (bzw. statt dessen, wenn nicht angemeldet) ergänzen:
```svelte
        <a class="col" href="#/sammlung">Meine Sammlung →</a>
```
  und Style `.col { display: inline-block; margin-top: 10px; font-weight: 800; font-size: 13px; }`.
- [ ] **Step 2:** `npm run check`; Screenshot `#/` als `participant` mit `setup-pool.mjs` → „Werwölfe … nicht mitbringen“, Link „Meine Sammlung →“.
- [ ] **Step 3: Commit** `git add src && git commit -m "Mein Lomitz: Spiele nicht mitbringen statt löschen, Link zur Sammlung"`

---

### Task 7: Gesamtprüfung, Deploy, Stand

**Files:**
- Modify: `docs/STAND.md`, `docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md` (§5 Datenmodell)

- [ ] **Step 1:** `npm run check && npm test && npm run build && npm run test:rls` → alles grün.
- [ ] **Step 2: Spec §5 Datenmodell** – Zeilen ergänzen/ändern:
```
profiles        … + collection_public (bool, Standard false)
collection_games id, profile_id, bgg_id (oder free_name), note, created_at   ← Sammlung, ohne Ausgabe
brought_games   id, registration_id, collection_id, created_at               ← Spieldaten kommen aus der Sammlung
game_wishes     collection_game_id, edition_id, profile_id, created_at
```
- [ ] **Step 3: Push** (wie M4: `gh auth switch --user pluviodev`, push mit gh-Credential, zurück zu `JHFinalHQ`), auf Pages-Action warten (`gh run list -R pluviodev/lomitz -L 1` → `completed success`).
- [ ] **Step 4: Live-Smoke** mit `tools/shot-as.mjs` gegen `https://pluviodev.github.io/lomitz/` und `tools/setup-pool.mjs`: `#/sammlung`, `#/spiele`, `#/spiele/neu`, `#/` je als `participant` → `SMOKE OK`, Inhalte wie in Task 5/6. Danach `select count(*) from auth.users where email like '%@example.com'` → 0 und `select count(*) from collection_games` → nur echte (aktuell 0).
- [ ] **Step 5: STAND.md** – M4b in „Fertig“, „Nächste Schritte“ → M5 zuerst. Migrationsnummer „zuletzt 0011“. Commit + Push.

---

## Self-Review

- **Spec-Abdeckung:** eigene Sammlung über Jahre → Task 1 (`collection_games` ohne Ausgabe) + Task 5. Mitbringen daraus → Task 1 (`collection_id`), Task 4 (Haken beim Hinzufügen), Task 5 (Haken je Spiel). Direkt eintragen legt in Sammlung an → Task 4. Kein BGG-Import → nicht gebaut. Sichtbarkeit pro Person, Standard privat → Task 1 (`collection_public default false`) + Schalter Task 5. Wünsche nur bei sichtbarer Sammlung, Besitzer sieht sie → Task 1 Policies/Sicht + Task 5.
- **Typen:** `CollectionItem`, `Wish`, `Titled`, `PoolGame.collection_id` in Task 2 definiert, in Task 3–6 so benutzt. `link` = Sammlungs-ID in Task 4 und Task 5/6 (Links).
- **Risiko:** zwischen Task 1 (Migration live) und Task 7 (Frontend live) ist „Spiel eintragen“ live kaputt – unkritisch, weil noch keine echten Nutzer; trotzdem Tasks zügig hintereinander.
