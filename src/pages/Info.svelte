<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import Markdown from '../components/Markdown.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadSchedule, type Edition } from '../lib/data';
  import { groupSchedule, type ScheduleItem } from '../lib/core/schedule.ts';
  import { formatDateRange } from '../lib/core/dates.ts';
  import { buildIcs } from '../lib/core/ics.ts';

  let edition = $state<Edition | null>(null);
  let items = $state<ScheduleItem[]>([]);
  let names = $state<string[]>([]);
  let unreachable = $state(false);

  onMount(async () => {
    try {
      edition = await activeEdition();
      items = await loadSchedule(edition.id);
      const { data } = await supabase.from('participants_public').select('name').eq('edition_id', edition.id);
      names = (data ?? []).map((p) => p.name as string).sort((a, b) => a.localeCompare(b, 'de'));
    } catch {
      unreachable = true;
    }
  });

  const days = $derived(groupSchedule(items));

  function downloadIcs() {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const blob = new Blob([buildIcs(edition!, items, stamp)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lomitz-${edition!.slug}.ics`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
</script>

<Nav active="info" />
{#if unreachable}
  <Unreachable />
{:else if edition}
  <main class="page">
    <h1 class="h-display">Info</h1>
    <div class="facts">
      <div class="row"><span>Wann</span><b>{formatDateRange(edition.starts_on, edition.ends_on)}</b></div>
      <div class="row"><span>Wo</span><b>{edition.location}{edition.address ? `, ${edition.address}` : ''}</b></div>
    </div>
    <button class="btn btn-o ics" onclick={downloadIcs}>In den Kalender (.ics)</button>
    {#if edition.info_md.trim()}<Markdown md={edition.info_md} />{/if}

    <h2>Ablaufplan</h2>
    {#each days as d (d.day)}
      <h3 class="day">{d.label}</h3>
      {#each d.items as i (i.id)}
        <div class="slot">
          <span class="time">{i.time}</span>
          <div><b>{i.title}</b>{#if i.description.trim()}<Markdown md={i.description} />{/if}</div>
        </div>
      {/each}
    {:else}
      <p class="muted">Der Ablaufplan kommt noch.</p>
    {/each}

    <a class="faqlink" href="#/faq">FAQ, Hausordnung und Checkliste vor der Abreise →</a>

    <h2>Wer ist dabei ({names.length})</h2>
    {#if names.length}
      <p class="names">{names.join(' · ')}</p>
    {:else}
      <p class="muted">Noch niemand zugesagt.</p>
    {/if}
  </main>
{/if}

<style>
  .facts { max-width: 560px; margin-bottom: 14px; }
  .ics { width: auto; padding: 11px 16px; font-size: 12px; margin-bottom: 20px; }
  .day { font-weight: 900; font-size: 15px; text-transform: uppercase; margin: 20px 0 4px; background: var(--lime); display: inline-block; padding: 2px 8px; }
  .slot { display: grid; grid-template-columns: 64px 1fr; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .time { font-weight: 800; }
  .slot :global(.md) { font-size: 14px; margin-top: 2px; }
  .faqlink { display: inline-flex; align-items: center; min-height: 40px; margin-top: 18px; font-weight: 800; }
  .names { font-weight: 600; max-width: 680px; }
  .muted { opacity: .7; }
</style>
