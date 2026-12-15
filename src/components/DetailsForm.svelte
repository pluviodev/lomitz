<script lang="ts">
  import { onMount } from 'svelte';
  import { callFunction, loadChoices, loadDuties, type Edition, type Registration } from '../lib/data';
  import { stayDays, validateDetails, type Duty } from '../lib/core/commitment.ts';
  import { daysOf, formatDayLabel } from '../lib/core/dates.ts';

  let { edition, reg, gameCount, onsaved }: {
    edition: Edition; reg: Registration; gameCount: number; onsaved: () => void;
  } = $props();

  const NOTHING = '';
  const ERR: Record<string, string> = {
    expired: 'Deine Frist ist leider abgelaufen.',
    no_game: 'Trag mindestens ein Spiel ein, das du auf jeden Fall mitbringst.',
  };

  const days = $derived(daysOf(edition.starts_on, edition.ends_on));
  let duties = $state<Duty[]>([]);
  let arrival = $state('');
  let departure = $state('');
  let picks = $state<Record<string, string | undefined>>({});
  let errors = $state<Record<string, string>>({});
  let failed = $state<string | null>(null);
  let saving = $state(false);
  let ready = $state(false);

  onMount(async () => {
    duties = await loadDuties(edition.id);
    const own = await loadChoices([reg.id]);
    picks = Object.fromEntries(own.map((c) => [c.day, c.duty_id ?? NOTHING]));
    arrival = reg.arrival_day ?? '';
    departure = reg.departure_day ?? '';
    ready = true;
  });

  const here = $derived(arrival && departure ? stayDays(days, arrival, departure) : []);

  async function save(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    const choices: Record<string, string | null | undefined> = {};
    for (const d of here) choices[d] = picks[d] === undefined ? undefined : picks[d] || null;
    errors = validateDetails({ arrival, departure, choices }, days, gameCount);
    if (Object.keys(errors).length) return;
    saving = true;
    try {
      const r = await callFunction<{ ok?: boolean; error?: string }>('admission', { action: 'details', arrival, departure, choices });
      if (r.ok) { onsaved(); return; }
      failed = ERR[r.error ?? ''] ?? 'Speichern hat nicht geklappt.';
    } catch {
      failed = 'Speichern hat nicht geklappt.';
    } finally {
      saving = false;
    }
  }
</script>

{#if ready}
  <form class="details" onsubmit={save} novalidate>
    <div class="two">
      <div>
        <label class="label" for="arr">Anreise</label>
        <select id="arr" class="input" bind:value={arrival}>
          <option value="" disabled>Tag wählen</option>
          {#each days as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
        </select>
        {#if errors.arrival}<p class="err">{errors.arrival}</p>{/if}
      </div>
      <div>
        <label class="label" for="dep">Abreise</label>
        <select id="dep" class="input" bind:value={departure}>
          <option value="" disabled>Tag wählen</option>
          {#each days as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
        </select>
        {#if errors.departure}<p class="err">{errors.departure}</p>{/if}
      </div>
    </div>

    {#if here.length}
      <span class="label dl">Wobei hilfst du mit?</span>
      <p class="sub">Erstmal nur eine Angabe – den Dienstplan macht die Orga später.</p>
      {#each here as d (d)}
        <div class="day">
          <label class="dname" for={`d-${d}`}>{formatDayLabel(d)}</label>
          <select id={`d-${d}`} class="input" bind:value={picks[d]}>
            <option value={undefined} disabled>bitte wählen</option>
            <option value={NOTHING}>nichts</option>
            {#each duties as du (du.id)}<option value={du.id}>{du.name}</option>{/each}
          </select>
          {#if errors[`day:${d}`]}<p class="err">{errors[`day:${d}`]}</p>{/if}
        </div>
      {/each}
    {/if}

    <div class="games">
      <span class="label">Spiele, die du mitbringst</span>
      {#if gameCount}
        <p>{gameCount} eingetragen – siehe „Deine Spiele“.</p>
      {:else}
        <p>Noch keins. Mindestens eins, das du auf jeden Fall mitbringst, gehört dazu.</p>
      {/if}
      <a class="add" href="#/spiele/neu">+ Spiel eintragen</a>
      {#if errors.games}<p class="err">{errors.games}</p>{/if}
    </div>

    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    <button class="btn" type="submit" disabled={saving}>{saving ? 'Wird gespeichert …' : 'Eckdaten speichern'}</button>
  </form>
{/if}

<style>
  .details { display: grid; gap: 14px; margin-top: 16px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .dl { margin: 4px 0 -6px; }
  .day { display: grid; gap: 4px; }
  .sub { margin: 0; font-size: 13px; opacity: .75; }
  .dname { font-weight: 700; font-size: 14px; }
  .games p { margin: 0 0 8px; font-size: 14px; }
  .add { display: block; border: 2.5px dashed var(--ink); padding: 12px; text-align: center; font-weight: 800; font-size: 13px; text-transform: uppercase; border-radius: 4px; text-decoration: none; }
</style>
