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
  .info .muted { margin-left: 6px; }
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
