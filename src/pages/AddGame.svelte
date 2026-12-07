<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, loadPool, myRegistration, type Registration } from '../lib/data';
  import type { BggHit } from '../lib/core/bgg.ts';
  import type { PoolGame } from '../lib/core/games.ts';

  let { link }: { link: string | null } = $props();

  let reg = $state<Registration | null>(null);
  let pool = $state<PoolGame[]>([]);
  let ready = $state(false);
  let bggAvailable = $state(false);
  let q = $state('');
  let hits = $state<BggHit[]>([]);
  let searching = $state(false);
  let notice = $state<string | null>(null);
  let freeName = $state('');
  let saving = $state(false);

  const UNAVAILABLE = 'BoardGameGeek ist gerade nicht erreichbar – trag das Spiel unten einfach mit Namen ein.';

  onMount(async () => {
    const ed = await activeEdition();
    reg = await myRegistration(ed.id);
    pool = await loadPool(ed.id);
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

  async function pick(h: BggHit) {
    saving = true;
    notice = null;
    const r = await callFunction<{ game?: unknown; error?: string }>('bgg', { action: 'thing', bgg_id: h.bgg_id })
      .catch(() => ({ error: 'x' }));
    if (r.error) { saving = false; notice = UNAVAILABLE; return; }
    const { error } = link
      ? await supabase.from('brought_games').update({ bgg_id: h.bgg_id, free_name: null }).eq('id', link)
      : await supabase.from('brought_games').insert({ registration_id: reg!.id, bgg_id: h.bgg_id });
    saving = false;
    if (error) { notice = 'Speichern hat nicht geklappt.'; return; }
    location.hash = '#/';
  }

  async function addFree(e: SubmitEvent) {
    e.preventDefault();
    const name = freeName.trim().slice(0, 120);
    if (!name) return;
    saving = true;
    const { error } = await supabase.from('brought_games').insert({ registration_id: reg!.id, free_name: name });
    saving = false;
    if (error) { notice = 'Speichern hat nicht geklappt.'; return; }
    location.hash = '#/';
  }
</script>

<Nav active="games" />
<main class="page">
  <h1 class="h-display">{link ? 'Mit BGG verknüpfen' : 'Spiel eintragen'}</h1>
  {#if !ready}
    <p>Lädt …</p>
  {:else if !reg || reg.status === 'cancelled'}
    <p>Spiele eintragen kann nur, wer für diese Ausgabe angemeldet ist.</p>
  {:else}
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
        <button class="btn" type="submit" disabled={saving || !freeName.trim()}>Eintragen</button>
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
</style>
