<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadChoices, loadDuties, type Edition } from '../lib/data';
  import type { Duty } from '../lib/core/commitment.ts';
  import { daysOf, formatDayLabel } from '../lib/core/dates.ts';

  type Person = { id: string; status: string; profiles: { name: string } };

  let edition = $state<Edition | null>(null);
  let duties = $state<Duty[]>([]);
  let people = $state<Person[]>([]);
  let choices = $state<{ registration_id: string; day: string; duty_id: string | null }[]>([]);
  let newName = $state('');
  let msg = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    duties = await loadDuties(edition!.id);
    const { data } = await supabase.from('registrations').select('id, status, profiles(name)')
      .eq('edition_id', edition!.id).not('status', 'in', '(cancelled,expired)');
    people = (data ?? []) as unknown as Person[];
    choices = await loadChoices(people.map((p) => p.id));
  }

  const days = $derived(edition ? daysOf(edition.starts_on, edition.ends_on) : []);
  // Vorläufige Angaben (noch nicht verbindlich) bekommen ein „(vorab)“
  const who = (dutyId: string | null, day: string) => choices.filter((c) => c.duty_id === dutyId && c.day === day)
    .map((c) => {
      const p = people.find((x) => x.id === c.registration_id);
      return p ? `${p.profiles.name}${p.status === 'confirmed' || p.status === 'reserved' ? '' : ' (vorab)'}` : '?';
    })
    .sort((a, b) => a.localeCompare(b, 'de'));

  async function add(e: SubmitEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const sort = duties.length ? Math.max(...duties.map((d) => d.sort)) + 1 : 0;
    const { error } = await supabase.from('duties').insert({ edition_id: edition!.id, name, sort });
    msg = error ? 'Anlegen hat nicht geklappt.' : null;
    newName = '';
    await load();
  }

  async function rename(d: Duty, name: string) {
    if (!name.trim() || name.trim() === d.name) return;
    await supabase.from('duties').update({ name: name.trim() }).eq('id', d.id);
    await load();
  }

  // Tag an/aus; alle Tage an = null (gilt dann auch, wenn sich die Tage der Ausgabe ändern)
  async function toggleDay(d: Duty, day: string) {
    const cur = d.days ?? days;
    const next = cur.includes(day) ? cur.filter((x) => x !== day) : [...cur, day].sort();
    const value = days.every((x) => next.includes(x)) ? null : next;
    const { error } = await supabase.from('duties').update({ days: value }).eq('id', d.id);
    msg = error ? 'Speichern hat nicht geklappt.' : null;
    await load();
  }
  const isOn = (d: Duty, day: string) => d.days === null || d.days.includes(day);
  // In der Übersicht: Dienste des Tages, dazu alte Angaben für inzwischen abgewählte Tage
  const shownOn = (day: string) => duties.filter((du) => isOn(du, day) || who(du.id, day).length);

  async function remove(d: Duty) {
    const { error } = await supabase.from('duties').delete().eq('id', d.id);
    confirmDel = null;
    msg = error ? 'Löschen hat nicht geklappt.' : `„${d.name}“ gelöscht.`;
    await load();
  }

</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Dienste</h1>
  <AdminTabs active="duties" />

  <form class="new" onsubmit={add}>
    <label class="label" for="dn">Neuer Dienst</label>
    <div class="line">
      <input id="dn" class="input" placeholder="z. B. Schnibbeln" bind:value={newName} />
      <button class="btn" type="submit" disabled={!newName.trim()}>Anlegen</button>
    </div>
  </form>
  {#if msg}<p class="notice" role="status">{msg}</p>{/if}

  {#if duties.length}
    <h2>Dienste</h2>
    <p class="hint">Unter jedem Dienst die Tage, an denen er gebraucht wird – nur dort kann man ihn wählen. Tage ohne Dienst fragt das Formular gar nicht ab.</p>
    {#each duties as du (du.id)}
      <div class="duty">
        <input class="input name" value={du.name} aria-label="Name" onchange={(e) => rename(du, e.currentTarget.value)} />
        <button class="lnk" onclick={() => (confirmDel = du.id)}>löschen</button>
      </div>
      <div class="days" role="group" aria-label={`Tage für ${du.name}`}>
        {#each days as d}
          <button class="chip" class:on={isOn(du, d)} aria-pressed={isOn(du, d)} onclick={() => toggleDay(du, d)}>{formatDayLabel(d).split(',')[0]}</button>
        {/each}
      </div>
      {#if confirmDel === du.id}
        <div class="really">
          <span>„{du.name}“ löschen? Wer ihn gewählt hat, steht dann auf „nichts“.</span>
          <button class="lnk" onclick={() => remove(du)}>Ja, löschen</button>
          <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
        </div>
      {/if}
    {/each}

    <h2>Wer will wann was machen</h2>
    <p class="hint">Nur die Angaben der Leute – den Plan macht ihr daraus. „(vorab)“ = noch nicht verbindlich angemeldet.</p>
    {#each days as d}
      <div class="day">
        <b>{formatDayLabel(d)}</b>
        {#each shownOn(d) as du (du.id)}
          {@const names = who(du.id, d)}
          <div class="row"><span>{du.name} ({names.length})</span><b>{names.join(', ') || '–'}</b></div>
        {/each}
        <div class="row"><span>nichts ({who(null, d).length})</span><b>{who(null, d).join(', ') || '–'}</b></div>
      </div>
    {/each}
  {:else}
    <p>Noch keine Dienste angelegt.</p>
  {/if}
</main>

<style>
  .new { max-width: 560px; }
  .line { display: flex; gap: 8px; }
  .line .btn { width: auto; padding: 12px 16px; }
  .hint { font-size: 13px; opacity: .75; }
  .duty { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; max-width: 560px; }
  .input.name { padding: 8px 10px; }
  .day { margin-bottom: 16px; }
  .days { display: flex; gap: 6px; flex-wrap: wrap; margin: -2px 0 14px; }
  .chip { border: 2px solid var(--ink); background: none; padding: 6px 10px; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; opacity: .45; }
  .chip.on { background: var(--lime); opacity: 1; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; }
  .really { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; padding: 8px 10px; background: rgba(207, 232, 74, .35); font-size: 14px; font-weight: 600; }
</style>
