<script lang="ts">
  import { onMount } from 'svelte';
  import { callFunction, loadChoices, loadDuties, type Edition, type Registration } from '../lib/data';
  import { dutiesOn, RIDE_LABEL, stayDays, validateDetails, type Duty, type RideMode } from '../lib/core/commitment.ts';
  import { daysOf, formatDayLabel } from '../lib/core/dates.ts';
  import AddGame from '../pages/AddGame.svelte';

  let { edition, reg, gameCount, onsaved, ongame }: {
    edition: Edition; reg: Registration; gameCount: number; onsaved: () => void; ongame: () => void;
  } = $props();
  let adding = $state(false);

  function gameAdded() {
    adding = false;
    ongame();
  }

  const NOTHING = '';
  const ERR: Record<string, string> = {
    expired: 'Deine Frist ist leider abgelaufen.',
    no_game: 'Trag mindestens ein Spiel ein, das du auf jeden Fall mitbringst.',
    bad_ride: 'Bitte die Angaben zur Mitfahrt prüfen.',
    ride_taken: 'Du hast schon zugesagte Mitfahrten – erst dort absagen (Seite „Mitfahren“), dann hier ändern.',
  };
  const RIDES: RideMode[] = ['car', 'seek', 'self'];

  const days = $derived(daysOf(edition.starts_on, edition.ends_on));
  let duties = $state<Duty[]>([]);
  let arrival = $state('');
  let departure = $state('');
  let picks = $state<Record<string, string | undefined>>({});
  let rideMode = $state<RideMode | null>(null);
  let rideFrom = $state('');
  let rideSeats = $state('');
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
    rideMode = reg.ride_mode;
    rideFrom = reg.ride_from ?? '';
    rideSeats = reg.ride_seats === null ? '' : String(reg.ride_seats);
    ready = true;
  });

  const here = $derived(arrival && departure ? stayDays(days, arrival, departure) : []);
  // Nur Tage, an denen überhaupt ein Dienst gebraucht wird; die übrigen zählen als „nichts“
  const dutyDays = $derived(here.filter((d) => dutiesOn(duties, d).length));
  const offered = (d: string, id: string | undefined) => id === NOTHING || dutiesOn(duties, d).some((x) => x.id === id);

  async function save(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    const choices: Record<string, string | null | undefined> = {};
    for (const d of here) {
      const p = picks[d];
      choices[d] = !dutyDays.includes(d) ? null : p === undefined || !offered(d, p) ? undefined : p || null;
    }
    const seats = rideSeats.trim() === '' ? null : Math.floor(Number(rideSeats));
    const ride = { ride_mode: rideMode, ride_from: rideFrom, ride_seats: Number.isNaN(seats) ? null : seats };
    errors = validateDetails({ arrival, departure, choices, ...ride }, days, gameCount);
    if (Object.keys(errors).length) return;
    saving = true;
    try {
      const r = await callFunction<{ ok?: boolean; error?: string }>('admission', { action: 'details', arrival, departure, choices, ...ride });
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
        <label class="label" for="arr">Voraussichtliche Anreise</label>
        <select id="arr" class="input" bind:value={arrival}>
          <option value="" disabled>Tag wählen</option>
          {#each days as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
        </select>
        {#if errors.arrival}<p class="err">{errors.arrival}</p>{/if}
      </div>
      <div>
        <label class="label" for="dep">Voraussichtliche Abreise</label>
        <select id="dep" class="input" bind:value={departure}>
          <option value="" disabled>Tag wählen</option>
          {#each days as d}<option value={d}>{formatDayLabel(d)}</option>{/each}
        </select>
        {#if errors.departure}<p class="err">{errors.departure}</p>{/if}
      </div>
    </div>

    {#if dutyDays.length}
      <span class="label dl">Wobei hilfst du mit?</span>
      <p class="sub">Erstmal nur eine Angabe – den Dienstplan macht die Orga später.</p>
      {#each dutyDays as d (d)}
        <div class="day">
          <label class="dname" for={`d-${d}`}>{formatDayLabel(d)}</label>
          <select id={`d-${d}`} class="input" bind:value={picks[d]}>
            <option value={undefined} disabled>bitte wählen</option>
            <option value={NOTHING}>nichts</option>
            {#each dutiesOn(duties, d) as du (du.id)}<option value={du.id}>{du.name}</option>{/each}
          </select>
          {#if errors[`day:${d}`]}<p class="err">{errors[`day:${d}`]}</p>{/if}
        </div>
      {/each}
    {/if}

    <fieldset class="ride">
      <legend class="label">Wie kommst du hin?</legend>
      {#each RIDES as m (m)}
        <label class="opt"><input type="radio" bind:group={rideMode} value={m} /> {RIDE_LABEL[m]}</label>
      {/each}
      {#if rideMode === 'car' || rideMode === 'seek'}
        <div class="two">
          <div>
            <label class="label" for="rfrom">{rideMode === 'car' ? 'Abfahrt in' : 'Mitfahrt ab'}</label>
            <input id="rfrom" class="input" placeholder="z. B. Hamburg" maxlength="80" bind:value={rideFrom} />
          </div>
          {#if rideMode === 'car'}
            <div>
              <label class="label" for="rseats">Freie Plätze</label>
              <input id="rseats" class="input" inputmode="numeric" placeholder="z. B. 3" bind:value={rideSeats} />
            </div>
          {/if}
        </div>
        <p class="sub">Absprachen laufen über die Seite „Mitfahren“, sobald du dabei bist.</p>
      {/if}
      {#if errors.ride}<p class="err">{errors.ride}</p>{/if}
    </fieldset>

    <div class="games">
      <span class="label">Spiele, die du mitbringst</span>
      {#if gameCount}
        <p>{gameCount} eingetragen – siehe „Deine Spiele“.</p>
      {:else}
        <p>Noch keins. Mindestens eins, das du auf jeden Fall mitbringst, gehört dazu.</p>
      {/if}
      <button type="button" class="add" onclick={() => (adding = true)}>+ Spiel eintragen</button>
      {#if errors.games}<p class="err">{errors.games}</p>{/if}
    </div>

    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    <button class="btn" type="submit" disabled={saving}>{saving ? 'Wird gespeichert …' : 'Eckdaten speichern'}</button>
  </form>
{/if}

{#if adding}
  <div class="overlay" role="dialog" aria-modal="true" aria-label="Spiel mitbringen">
    <div class="sheet">
      <button type="button" class="close" onclick={() => (adding = false)}>Schließen ✕</button>
      <AddGame link={null} embedded ondone={gameAdded} />
    </div>
  </div>
{/if}

<style>
  .details { display: grid; gap: 14px; margin-top: 16px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .dl { margin: 4px 0 -6px; }
  .day { display: grid; gap: 4px; }
  .sub { margin: 0; font-size: 13px; opacity: .75; }
  .dname { font-weight: 700; font-size: 14px; }
  .ride { border: 0; padding: 0; margin: 0; display: grid; gap: 8px; }
  .opt { display: flex; gap: 10px; align-items: center; font-weight: 600; font-size: 15px; min-height: 32px; }
  .opt input { width: 20px; height: 20px; accent-color: var(--ink); }
  .games p { margin: 0 0 8px; font-size: 14px; }
  .overlay { position: fixed; inset: 0; z-index: 50; background: rgba(23, 53, 42, .55); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow-y: auto; }
  .sheet { background: #fff; width: 100%; max-width: 600px; padding: 18px 16px 24px; border-radius: 6px; margin-top: 4vh; }
  .close { display: block; margin: 0 0 8px auto; background: none; border: 0; font: inherit; font-weight: 800; font-size: 14px; padding: 8px 4px; cursor: pointer; }
  .add { display: block; width: 100%; background: transparent; color: var(--ink); cursor: pointer; font: inherit; border: 2.5px dashed var(--ink); padding: 12px; text-align: center; font-weight: 800; font-size: 13px; text-transform: uppercase; border-radius: 4px; text-decoration: none; }
</style>
