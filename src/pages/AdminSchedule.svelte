<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadSchedule, type Edition } from '../lib/data';
  import { groupSchedule, type ScheduleItem } from '../lib/core/schedule.ts';
  import { daysOf, formatDayLabel } from '../lib/core/dates.ts';

  let edition = $state<Edition | null>(null);
  let items = $state<ScheduleItem[]>([]);
  let day = $state('');
  let time = $state('');
  let title = $state('');
  let description = $state('');
  let failed = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    day = edition.starts_on;
    await load();
  });
  async function load() { items = await loadSchedule(edition!.id); }

  const days = $derived(groupSchedule(items));
  const allDays = $derived(edition ? daysOf(edition.starts_on, edition.ends_on) : []);

  async function add(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    if (!title.trim()) { failed = 'Bitte einen Titel eintragen.'; return; }
    const sort = Math.max(-1, ...items.filter((i) => i.day === day).map((i) => i.sort)) + 1;
    const { error } = await supabase.from('schedule_items').insert({
      edition_id: edition!.id, day, time: time.trim(), title: title.trim(), description: description.trim(), sort,
    });
    if (error) { failed = 'Speichern hat nicht geklappt.'; return; }
    time = ''; title = ''; description = '';
    await load();
  }

  async function remove(id: string) {
    await supabase.from('schedule_items').delete().eq('id', id);
    await load();
  }

  /** Mit dem Nachbarn tauschen; sort wird dabei auf die Listenposition normalisiert. */
  async function move(list: ScheduleItem[], idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const order = [...list];
    [order[idx], order[j]] = [order[j], order[idx]];
    await Promise.all(order.map((it, n) => supabase.from('schedule_items').update({ sort: n }).eq('id', it.id)));
    await load();
  }
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Ablaufplan</h1>
  <AdminTabs active="schedule" />

  <form class="box" onsubmit={add} novalidate>
    <span class="label">Neuer Punkt</span>
    <div class="two">
      <select class="input" bind:value={day} aria-label="Tag">
        {#each allDays as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
      </select>
      <input class="input" bind:value={time} placeholder="Uhrzeit, z. B. 18:00" aria-label="Uhrzeit" />
    </div>
    <input class="input" bind:value={title} placeholder="Titel, z. B. Abendessen" aria-label="Titel" />
    <textarea class="input" rows="3" bind:value={description} placeholder="Beschreibung (optional, Markdown)" aria-label="Beschreibung"></textarea>
    <button class="btn" type="submit">Hinzufügen</button>
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  </form>

  {#each days as d (d.day)}
    <h2>{d.label}</h2>
    {#each d.items as i, idx (i.id)}
      <div class="item">
        <span><b>{i.time}</b> {i.title}</span>
        <span class="acts">
          <button class="lnk" aria-label="nach oben" disabled={idx === 0} onclick={() => move(d.items, idx, -1)}>↑</button>
          <button class="lnk" aria-label="nach unten" disabled={idx === d.items.length - 1} onclick={() => move(d.items, idx, 1)}>↓</button>
          <button class="lnk" onclick={() => remove(i.id)}>löschen</button>
        </span>
      </div>
    {/each}
  {:else}
    <p class="muted">Noch keine Punkte.</p>
  {/each}
</main>

<style>
  .box { display: grid; gap: 10px; padding: 14px; border: 2.5px solid var(--ink); max-width: 680px; margin-bottom: 10px; }
  .box .btn { width: auto; justify-self: start; padding: 11px 18px; }
  .two { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
  .item { display: flex; justify-content: space-between; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .acts { display: flex; gap: 10px; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 14px; }
  .lnk:disabled { opacity: .3; cursor: default; }
  .muted { opacity: .7; }
</style>
