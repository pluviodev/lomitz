<script lang="ts">
  import { onMount } from 'svelte';
  import tableImg from '../../assets/fotos/spieletisch.jpg';
  import Nav from '../components/Nav.svelte';
  import GameCard from '../components/GameCard.svelte';
  import GameSheet from '../components/GameSheet.svelte';
  import { auth } from '../lib/session.svelte';
  import { activeEdition, loadInterest, loadPool, setInterest } from '../lib/data';
  import { filterGames, groupGames, interestSummary, type GameFilter, type GameGroup, type Interest, type InterestKind, type PoolGame } from '../lib/core/games.ts';

  let pool = $state<PoolGame[]>([]);
  let interest = $state<Interest[]>([]);
  let loaded = $state(false);
  let filter = $state<GameFilter>({ players: null, maxTime: null, maxWeight: null });
  let adding = $state(false);

  onMount(load);

  async function load() {
    const ed = await activeEdition();
    // Nur Spiele der endgültig Angemeldeten (die eigenen liefert die Sicht immer mit)
    pool = (await loadPool(ed.id)).filter((g) => g.reg_status === 'confirmed');
    interest = await loadInterest(pool.map((g) => g.id));
    loaded = true;
  }

  async function gameAdded() {
    adding = false;
    await load();
  }

  const all = $derived(groupGames(pool));
  const shown = $derived(filterGames(all, filter));
  const me = $derived(auth.profile?.id ?? '');

  async function toggle(group: GameGroup, kind: InterestKind) {
    const s = interestSummary(group, interest, kind, me);
    await setInterest(group.copies.map((c) => c.id), kind, !s.mine);
    interest = await loadInterest(pool.map((g) => g.id));
  }

  const PLAYERS: (number | null)[] = [null, 2, 3, 4, 5, 6];
  const TIMES: (number | null)[] = [null, 30, 60, 90, 120];
  const WEIGHTS: { v: number | null; l: string }[] = [{ v: null, l: 'egal' }, { v: 2, l: 'leicht' }, { v: 3, l: 'bis mittel' }];
</script>

<Nav active="games" />
<header class="head" style={`background-image:url(${tableImg})`}>
  <h1 class="h-display">Spiele</h1>
</header>
<main class="page">
  <div class="filters">
    <div>
      <span class="label">Spieler</span>
      <div class="chips">{#each PLAYERS as p}<button class:on={filter.players === p} onclick={() => (filter.players = p)}>{p ?? 'egal'}</button>{/each}</div>
    </div>
    <div>
      <span class="label">Dauer</span>
      <div class="chips">{#each TIMES as t}<button class:on={filter.maxTime === t} onclick={() => (filter.maxTime = t)}>{t ? `bis ${t} Min` : 'egal'}</button>{/each}</div>
    </div>
    <div>
      <span class="label">Komplexität</span>
      <div class="chips">{#each WEIGHTS as w}<button class:on={filter.maxWeight === w.v} onclick={() => (filter.maxWeight = w.v)}>{w.l}</button>{/each}</div>
    </div>
  </div>

  {#if loaded}
    <p class="count">{shown.length} von {all.length} Spielen · <button class="lnk" onclick={() => (adding = true)}>+ Spiel eintragen</button></p>
    {#each shown as group (group.key)}
      <GameCard {group}
        play={interestSummary(group, interest, 'play', me)}
        teach={interestSummary(group, interest, 'teach', me)}
        onToggle={(k) => toggle(group, k)} />
    {:else}
      <p>{all.length ? 'Kein Spiel passt zu diesen Filtern.' : 'Noch keine Spiele eingetragen.'}</p>
    {/each}
  {/if}

  <p class="bgg">Spieldaten: <a href="https://boardgamegeek.com" target="_blank" rel="noopener">Powered by BoardGameGeek</a></p>
</main>

{#if adding}<GameSheet onclose={() => (adding = false)} ondone={gameAdded} />{/if}

<style>
  .head { height: 150px; background-size: cover; background-position: center; display: flex; align-items: flex-end; padding: 0 16px 18px; }
  .head h1 { font-size: clamp(40px, 11vw, 64px); background: var(--lime); padding: 6px 14px 2px; }
  .filters { display: grid; gap: 12px; margin-bottom: 18px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { border: 2px solid var(--ink); background: #fff; border-radius: 4px; padding: 6px 10px; font-weight: 800; font-size: 13px; cursor: pointer; }
  .chips button.on { background: var(--ink); color: #fff; }
  .count { font-weight: 600; }
  .lnk { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; color: inherit; text-decoration: underline; cursor: pointer; }
  .bgg { margin-top: 32px; font-size: 13px; opacity: .75; }
  @media (min-width: 700px) { .head { height: 190px; padding: 0 40px 24px; } }
</style>
