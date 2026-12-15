<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, loadCollections, loadPool, myRegistration, type Edition, type Registration } from '../lib/data';
  import type { BggHit } from '../lib/core/bgg.ts';
  import type { PoolGame } from '../lib/core/games.ts';
  import { findInCollection, type CollectionItem } from '../lib/core/collection.ts';

  // embedded: als Fenster über dem Eckdaten-Formular, ondone statt Seitenwechsel (Eingaben bleiben stehen)
  let { link, embedded = false, ondone }: { link: string | null; embedded?: boolean; ondone?: () => void } = $props();

  function done() {
    if (ondone) ondone();
    else location.hash = '#/';
  }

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

  const UNAVAILABLE = 'BoardGameGeek ist gerade nicht erreichbar – trag das Spiel unten einfach mit Namen ein.';
  const me = $derived(auth.profile?.id ?? '');
  const canBring = $derived(!!reg && ['registered', 'reserved', 'confirmed', 'waitlist'].includes(reg.status));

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
  const bringing = (id: number) => pool.some((g) => g.owner_id === me && g.bgg_id === id);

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
    if (!pool.some((g) => g.collection_id === collectionId)) {
      const { error } = await supabase.from('brought_games').insert({ registration_id: reg!.id, collection_id: collectionId });
      if (error) { saving = false; notice = 'Speichern hat nicht geklappt.'; return; }
    }
    saving = false;
    done();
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
      if (error) { notice = error.code === '23505' ? 'Dieses Spiel hast du schon eingetragen.' : 'Speichern hat nicht geklappt.'; return; }
      done();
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

{#if !embedded}<Nav active="games" />{/if}
<main class:page={!embedded}>
  {#if embedded}
    <h2 class="eh">Spiel mitbringen</h2>
  {:else}
    <h1 class="h-display">{link ? 'Mit BGG verknüpfen' : 'Spiel mitbringen'}</h1>
  {/if}
  {#if !ready}
    <p>Lädt …</p>
  {:else if !canBring && !link}
    <p class="notice">Spiele trägst du ein, sobald du für {edition?.title} angemeldet bist.</p>
  {:else}
    {#if !link}
      <p class="expl">Welches Spiel bringst du zu {edition?.title} mit? Bringen andere dasselbe, steht es auf der Spiele-Seite trotzdem nur einmal.</p>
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
              {#if bringing(h.bgg_id)}<span class="tag">bringst du schon mit</span>{/if}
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

<style>
  .hits { list-style: none; padding: 0; margin: 12px 0 0; }
  .hit { width: 100%; text-align: left; background: #fff; border: 0; border-top: 2px solid var(--ink); padding: 12px 4px; cursor: pointer; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
  .hit:hover { background: rgba(207, 232, 74, .35); }
  .muted { opacity: .65; font-size: 14px; }
  .free { display: grid; gap: 10px; max-width: 560px; }
  .input { max-width: 560px; }
  .expl { max-width: 560px; margin: 0 0 10px; }
  .eh { margin: 0 0 8px; font-size: 22px; }
</style>
