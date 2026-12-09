<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import Markdown from '../components/Markdown.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { activeEdition, loadSections } from '../lib/data';
  import { checklistItems, groupSections, type InfoSection } from '../lib/core/sections.ts';

  let sections = $state<InfoSection[]>([]);
  let loaded = $state(false);
  let unreachable = $state(false);
  /** Haken je Checkliste, nur auf diesem Gerät gespeichert */
  let ticks = $state<Record<string, number[]>>({});

  const key = (id: string) => `lomitz-check-${id}`;

  onMount(async () => {
    try {
      const ed = await activeEdition();
      sections = await loadSections(ed.id);
      for (const s of sections.filter((x) => x.kind === 'checklist')) {
        try { ticks[s.id] = JSON.parse(localStorage.getItem(key(s.id)) ?? '[]'); } catch { ticks[s.id] = []; }
      }
    } catch {
      unreachable = true;
    }
    loaded = true;
  });

  const g = $derived(groupSections(sections));

  function toggle(id: string, i: number) {
    const cur = ticks[id] ?? [];
    ticks[id] = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i];
    localStorage.setItem(key(id), JSON.stringify(ticks[id]));
  }
  function reset(id: string) {
    ticks[id] = [];
    localStorage.removeItem(key(id));
  }
</script>

<Nav active="faq" />
{#if unreachable}
  <Unreachable />
{:else}
  <main class="page">
    <h1 class="h-display">FAQ & Haus</h1>

    {#if loaded && !sections.length}<p class="muted">Hier kommen bald FAQ, Hausordnung und Co.</p>{/if}

    {#if g.faq.length}
      <h2>Häufige Fragen</h2>
      {#each g.faq as s (s.id)}
        <details class="item">
          <summary>{s.title}</summary>
          <div class="body"><Markdown md={s.body_md} /></div>
        </details>
      {/each}
    {/if}

    {#if g.house.length}
      <h2>Spielregeln & Haus</h2>
      {#each g.house as s (s.id)}
        <details class="item">
          <summary>{s.title}</summary>
          <div class="body"><Markdown md={s.body_md} /></div>
        </details>
      {/each}
    {/if}

    {#each g.checklist as s (s.id)}
      {@const c = checklistItems(s.body_md)}
      {@const done = (ticks[s.id] ?? []).length}
      <section class="check">
        <h2>{s.title}</h2>
        <p class="progress"><b>{done} von {c.items.length}</b> erledigt
          {#if done}<button class="lnk" onclick={() => reset(s.id)}>zurücksetzen</button>{/if}</p>
        <ul>
          {#each c.items as item, i}
            <li>
              <label class:on={(ticks[s.id] ?? []).includes(i)}>
                <input type="checkbox" checked={(ticks[s.id] ?? []).includes(i)} onchange={() => toggle(s.id, i)} />
                <span>{item}</span>
              </label>
            </li>
          {/each}
        </ul>
        {#if c.rest}<div class="rest"><Markdown md={c.rest} /></div>{/if}
        <p class="hint">Die Haken speichert nur dein Handy – sie sind für niemanden sonst sichtbar.</p>
      </section>
    {/each}
  </main>
{/if}

<style>
  .item { border-top: 2px solid var(--ink); max-width: 680px; }
  .item:last-of-type { border-bottom: 2px solid var(--ink); }
  summary { cursor: pointer; font-weight: 800; font-size: 17px; padding: 14px 32px 14px 0; min-height: 48px; list-style: none; position: relative; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: '+'; position: absolute; right: 4px; top: 10px; font-size: 24px; font-weight: 900; }
  details[open] summary::after { content: '–'; }
  .body { padding: 0 0 12px; }
  .check { max-width: 680px; margin-top: 8px; }
  .progress { font-size: 14px; display: flex; gap: 12px; align-items: center; margin: 0 0 8px; }
  ul { list-style: none; padding: 0; margin: 0; }
  li label { display: flex; gap: 12px; align-items: flex-start; padding: 11px 0; border-top: 1px solid var(--line); cursor: pointer; font-size: 16px; }
  li label.on span { text-decoration: line-through; opacity: .55; }
  li input { width: 24px; height: 24px; accent-color: var(--ink); flex: none; margin: 0; }
  .rest { margin-top: 12px; }
  .hint { font-size: 13px; opacity: .65; }
  .lnk { background: none; border: 0; padding: 0; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
  .muted { opacity: .7; }
</style>
