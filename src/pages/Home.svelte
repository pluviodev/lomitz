<script lang="ts">
  import { onMount } from 'svelte';
  import headImg from '../../assets/fotos/spielabend-verwaschen.jpg';
  import Nav from '../components/Nav.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import DetailsForm from '../components/DetailsForm.svelte';
  import GameSheet from '../components/GameSheet.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, loadChoices, loadDuties, myOpening, myRegistration, myWaitlistPosition, openIncomingRides, resetMyStatus, type Edition, type Registration } from '../lib/data';
  import { countdownText, openingOf } from '../lib/core/commitment.ts';
  import { formatDayLabel } from '../lib/core/dates.ts';
  import { formatDateRange, formatDateTime } from '../lib/core/dates.ts';
  import { amountFor, formatEuro, paymentReference } from '../lib/core/money.ts';
  import { cancelFeeApplies, leftoverOpen } from '../lib/core/deadlines.ts';
  import { STATUS_LABEL } from '../lib/core/types.ts';
  import { loadInterest, loadPool } from '../lib/data';
  import { gameTitle, type Interest, type PoolGame } from '../lib/core/games.ts';

  const name = $derived(auth.profile?.name ?? '');
  let edition = $state<Edition | null>(null);
  let reg = $state<Registration | null>(null);
  let loading = $state(true);
  let unreachable = $state(false);
  let confirmCancel = $state(false);
  let cancelling = $state(false);
  let mine = $state<PoolGame[]>([]);
  let interest = $state<Interest[]>([]);
  let opensAt = $state<string | null>(null);
  let now = $state(new Date());
  let confirmCommit = $state(false);
  let committing = $state(false);
  let commitMsg = $state<string | null>(null);
  let editDetails = $state(false);
  let dutyText = $state<{ day: string; text: string }[]>([]);
  let rideOpen = $state(0);
  let waitPos = $state<number | null>(null);
  let addingGame = $state(false);

  $effect(() => {
    const t = setInterval(() => (now = new Date()), 30_000);
    return () => clearInterval(t);
  });

  onMount(load);

  async function load() {
    try {
      edition = await activeEdition();
      reg = await myRegistration(edition.id);
      resetMyStatus();
      rideOpen = reg?.status === 'confirmed' ? await openIncomingRides().catch(() => 0) : 0;
      waitPos = reg?.status === 'waitlist' ? await myWaitlistPosition().catch(() => null) : null;
      if (reg) {
        opensAt = await myOpening(reg.id);
        const [duties, choices] = await Promise.all([loadDuties(edition.id), loadChoices([reg.id])]);
        dutyText = choices.sort((a, b) => a.day.localeCompare(b.day))
          .map((c) => ({ day: c.day, text: duties.find((d) => d.id === c.duty_id)?.name ?? 'nichts' }));
      }
      const pool = await loadPool(edition.id);
      mine = pool.filter((g) => g.owner_id === auth.profile?.id);
      interest = await loadInterest(mine.map((g) => g.id));
    } catch {
      unreachable = true;
    }
    loading = false;
  }

  async function cancel() {
    if (!reg) return;
    cancelling = true;
    const { data, error } = await supabase.from('registrations').update({ status: 'cancelled' })
      .eq('id', reg.id).select('*').single();
    cancelling = false;
    confirmCancel = false;
    if (!error) reg = data as Registration;
  }

  async function commit() {
    committing = true;
    commitMsg = null;
    try {
      const r = await callFunction<{ ok?: boolean; status?: string; error?: string }>('admission', { action: 'commit' });
      if (!r.ok) commitMsg = r.error === 'not_open' ? 'Die verbindliche Anmeldung ist noch nicht offen.' : 'Das hat nicht geklappt – bitte nochmal versuchen.';
    } catch {
      commitMsg = 'Das hat nicht geklappt – bitte nochmal versuchen.';
    }
    committing = false;
    confirmCommit = false;
    await load();
  }

  // Nur die eigenen Spiele neu laden – das offene Eckdaten-Formular behält seine Eingaben
  async function reloadGames() {
    if (!edition) return;
    const pool = await loadPool(edition.id);
    mine = pool.filter((g) => g.owner_id === auth.profile?.id);
    interest = await loadInterest(mine.map((g) => g.id));
  }

  async function detailsSaved() {
    editDetails = false;
    await load();
  }

  async function removeGame(id: string) {
    await supabase.from('brought_games').delete().eq('id', id);
    mine = mine.filter((g) => g.id !== id);
  }
  const playCount = (id: string) => interest.filter((i) => i.brought_game_id === id && i.kind === 'play').length;

  const amount = $derived(reg && edition ? Number(reg.amount ?? amountFor(reg.price_category, edition)) : 0);
  const showLeftover = $derived(!!reg && !!edition && reg.status === 'confirmed' && leftoverOpen(new Date(), edition));
  async function chooseLeftover(choice: 'refund' | 'donate') {
    const { data, error } = await supabase.from('registrations').update({ leftover_choice: choice })
      .eq('id', reg!.id).select('*').single();
    if (!error) reg = data as Registration;
  }
  const opening = $derived(openingOf(opensAt, now));
  const ACTIVE = ['registered', 'reserved', 'confirmed', 'waitlist'];
  const needsDetails = $derived(!!reg && ACTIVE.includes(reg.status) && !reg.details_done_at);
  const canBringGames = $derived(!!reg && ACTIVE.includes(reg.status));
  const draft = $derived(!!reg && (reg.status === 'registered' || reg.status === 'waitlist'));
  const feeApplies = $derived(edition ? cancelFeeApplies(new Date(), edition) : false);
</script>

{#if unreachable}
  <Unreachable />
{:else}
  <Nav active="home" />
  <header class="head" style={`background-image:url(${headImg})`}>
    <h1 class="h-display">Moin{name ? ` ${name.split(' ')[0]}` : ''}!</h1>
  </header>

  {#if !loading && edition && reg?.status === 'registered' && opening.state !== 'unset'}
    <section class="go" class:live={opening.state === 'open'} aria-live="polite">
      {#if opening.state === 'soon'}
        <div class="go-lab">Verbindliche Anmeldung</div>
        <p class="go-big">öffnet am {formatDateTime(opening.at)} Uhr</p>
        <p class="go-cd">{countdownText(opening.at, now)}</p>
        <p class="go-txt">Dann gilt: Wer zuerst kommt, bekommt einen Platz. {reg.details_done_at ? 'Deine Eckdaten sind schon da – damit bist du beim Klick sofort dabei.' : 'Tipp: Trag deine Eckdaten unten schon vorher ein, dann bist du beim Klick sofort dabei.'}</p>
      {:else if !confirmCommit}
        <p class="go-big">Jetzt verbindlich anmelden!</p>
        <p class="go-txt">Wer zuerst kommt, bekommt einen Platz.</p>
        <button class="btn go-btn" onclick={() => (confirmCommit = true)}>Ich bin wirklich dabei</button>
      {:else}
        <p class="go-big">Verbindlich anmelden?</p>
        {#if reg.details_done_at}
          <p class="go-txt">Deine Eckdaten sind schon da – bekommst du einen Platz, bist du sofort dabei und überweist dann {formatEuro(amount)}.</p>
        {:else}
          <p class="go-txt">Bekommst du einen Platz, ist er eine Woche für dich reserviert. In der Zeit trägst du deine Eckdaten ein, danach überweist du {formatEuro(amount)}.</p>
        {/if}
        <div class="go-two">
          <button class="btn go-btn" onclick={commit} disabled={committing}>{committing ? 'Einen Moment …' : 'Ja, ich bin dabei'}</button>
          <button class="btn btn-o" onclick={() => (confirmCommit = false)}>Doch nicht</button>
        </div>
      {/if}
      {#if commitMsg}<p class="err" role="alert">{commitMsg}</p>{/if}
    </section>
  {/if}

  {#if !loading && edition}
    <div class="grid">
      <section class="cell">
        <div class="lab">Dein Status</div>
        {#if !reg}
          <p>Für {edition.title} bist du noch nicht angemeldet. Die Anmeldung läuft über einen Einladungslink der Orga.</p>
        {:else}
          <div class="st" class:off={reg.status === 'cancelled'}>{STATUS_LABEL[reg.status]}</div>
          {#if reg.status === 'registered' && opening.state === 'unset'}
            <p class="hint">Deine Vorab-Anmeldung ist da. Wann die <b>verbindliche Anmeldung</b> öffnet, gibt die Orga noch bekannt – du bekommst dann eine Mail.</p>
          {/if}
          {#if reg.status === 'reserved' && reg.reserved_until}
            <p class="hint"><b>Dein Platz ist bis {formatDateTime(reg.reserved_until)} Uhr reserviert.</b> Trag bis dahin deine Eckdaten ein – sonst verfällt er und geht an die nächste Person auf der Warteliste.</p>
          {:else if reg.status === 'reserved'}
            <p class="hint"><b>Dein Platz ist reserviert.</b> Als Orga hast du keine Frist – trag deine Eckdaten ein, wann es dir passt.</p>
          {/if}
          {#if rideOpen}<p class="notice"><a href="#/mitfahren">Du hast {rideOpen} offene Mitfahr-{rideOpen === 1 ? 'Anfrage' : 'Anfragen'} →</a></p>{/if}
          {#if reg.status === 'waitlist'}<p class="hint">{#if waitPos}<b>Du bist auf Platz {waitPos} der Warteliste.</b> {/if}Sobald ein Platz frei wird, rückst du nach und bekommst eine Mail.</p>{/if}
          {#if reg.status === 'expired'}<p class="hint">Deine Eckdaten kamen nicht rechtzeitig, der Platz ist weitergegangen. Wenn du trotzdem mitkommen möchtest, melde dich bei der Orga.</p>{/if}
          {#if needsDetails || editDetails}
            <h2 class="dh">{editDetails ? 'Eckdaten ändern' : draft ? 'Deine Eckdaten – schon mal vorab' : 'Deine Eckdaten'}</h2>
            {#if draft && !editDetails}<p class="hint">Wenn du sie jetzt schon einträgst, bist du beim verbindlichen Anmelden sofort dabei (sofern ein Platz frei ist).</p>{/if}
            <DetailsForm {edition} {reg} gameCount={mine.length} onsaved={detailsSaved} ongame={reloadGames} />
            {#if editDetails}<button class="lnk" onclick={() => (editDetails = false)}>abbrechen</button>{/if}
          {/if}
          <div class="rows">
            <div class="row"><span>Zeitraum</span><b>{formatDateRange(edition.starts_on, edition.ends_on)}</b></div>
            <div class="row"><span>Beitrag</span><b>{formatEuro(amount)}</b></div>
            {#if reg.status === 'confirmed'}
              <div class="row"><span>Bezahlt</span><b>{reg.paid ? 'ja' : 'noch offen'}</b></div>
            {/if}
            {#if reg.details_done_at && reg.arrival_day && reg.departure_day && !editDetails}
              <div class="row"><span>Voraussichtliche Anreise</span><b>{formatDayLabel(reg.arrival_day)}</b></div>
              <div class="row"><span>Voraussichtliche Abreise</span><b>{formatDayLabel(reg.departure_day)}</b></div>
              {#if reg.ride_mode}
                <div class="row"><span>Anreise mit</span><b>{reg.ride_mode === 'car' ? `Auto ab ${reg.ride_from}, ${reg.ride_seats} Plätze` : reg.ride_mode === 'seek' ? `sucht Mitfahrt ab ${reg.ride_from}` : 'kommt selbst hin'}</b></div>
              {/if}
              {#each dutyText as t (t.day)}
                <div class="row"><span>Dienst {formatDayLabel(t.day).split(',')[0]}</span><b>{t.text}</b></div>
              {/each}
            {/if}
            <div class="row"><span>Angemeldet am</span><b>{formatDateTime(reg.registered_at)}</b></div>
          </div>
          {#if showLeftover}
            <div class="leftover">
              <b>Restgeld</b> – falls von deinem Beitrag etwas übrig bleibt:
              <div class="lo-btns">
                <button class="btn" class:btn-o={reg.leftover_choice !== 'refund'} onclick={() => chooseLeftover('refund')}>Zurück überweisen</button>
                <button class="btn" class:btn-o={reg.leftover_choice !== 'donate'} onclick={() => chooseLeftover('donate')}>Spenden</button>
              </div>
            </div>
          {/if}
          {#if reg.status === 'confirmed' && !reg.paid}
            <div class="pay">
              {#if edition.bank_iban}
                <b>Überweisung:</b> {edition.bank_recipient} · {edition.bank_iban}<br />
              {:else}
                <b>Überweisung:</b> Die Kontodaten trägt die Orga noch ein.<br />
              {/if}
              Betrag: <b>{formatEuro(amount)}</b><br />
              Verwendungszweck: <b>{paymentReference(edition.payment_reference_pattern, name, edition)}</b>
            </div>
          {/if}
          {#if reg.details_done_at && !editDetails && ACTIVE.includes(reg.status)}
            <button class="lnk edit" onclick={() => (editDetails = true)}>Eckdaten ändern</button>
          {/if}
          {#if reg.status !== 'cancelled' && reg.status !== 'expired'}
            {#if !confirmCancel}
              <button class="btn btn-o cancel" onclick={() => (confirmCancel = true)}>Absagen</button>
            {:else}
              <div class="confirm">
                <p><b>Wirklich absagen?</b> Dein Platz geht an die nächste Person auf der Warteliste.</p>
                {#if feeApplies}
                  <p class="notice">Der Stichtag ({edition.cancel_fee_after?.split('-').reverse().join('.')}) ist vorbei: Wer jetzt ohne Ersatzperson absagt, beteiligt sich an den schon angefallenen Kosten.</p>
                {/if}
                <button class="btn" onclick={cancel} disabled={cancelling}>Ja, absagen</button>
                <button class="btn btn-o" onclick={() => (confirmCancel = false)}>Doch nicht</button>
              </div>
            {/if}
          {/if}
        {/if}
      </section>
      <section class="cell">
        <div class="lab">Deine Spiele</div>
        <div class="mg">
          {#each mine as g (g.id)}
            <div>
              <b>{gameTitle(g)}</b>
              <span>
                {playCount(g.id) ? `${playCount(g.id)} wollen spielen · ` : ''}
                {#if !g.bgg_id}<a href={`#/spiele/verknuepfen/${g.collection_id}`}>mit BGG verknüpfen</a> · {/if}
                <button class="lnk" onclick={() => removeGame(g.id)}>nicht mitbringen</button>
              </span>
            </div>
          {:else}
            <p>Du bringst noch keine Spiele mit.</p>
          {/each}
        </div>
        {#if canBringGames}
          <button class="add" onclick={() => (addingGame = true)}>+ Spiel eintragen</button>
        {:else}
          <p class="hint">Spiele kannst du gerade nicht eintragen.</p>
        {/if}
      </section>
    </div>
  {/if}
{/if}


{#if addingGame}<GameSheet onclose={() => (addingGame = false)} ondone={() => { addingGame = false; load(); }} />{/if}

<style>
  .head { height: 170px; background-size: cover; background-position: center; display: flex; align-items: flex-end; padding: 0 16px 20px; }
  h1 { font-size: clamp(40px, 11vw, 64px); background: var(--lime); padding: 6px 14px 2px; display: inline-block; }
  .grid { display: grid; }
  .cell { padding: 24px 16px; border-bottom: 2px solid var(--ink); }
  .lab { font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  .st { display: inline-block; margin-top: 8px; background: var(--lime); font-weight: 900; font-size: 26px; text-transform: uppercase; padding: 4px 12px; }
  .st.off { background: transparent; box-shadow: inset 0 0 0 2.5px var(--ink); }
  .hint { margin: 10px 0 0; font-size: 14px; }
  .rows { margin-top: 14px; }
  .leftover { margin-top: 16px; font-size: 14px; }
  .lo-btns { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .lo-btns .btn { width: auto; padding: 11px 14px; font-size: 12px; }
  .pay { background: var(--ink); color: #fff; padding: 14px 16px; margin-top: 14px; font-size: 14px; line-height: 1.6; border-radius: 4px; }
  .pay b { color: var(--lime); }
  .cancel { margin-top: 18px; width: auto; padding: 10px 18px; }
  .confirm { margin-top: 18px; display: grid; gap: 10px; }
  .confirm p { margin: 0; }
  .mg { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
  .mg > div { border-top: 4px solid var(--ink); padding-top: 8px; display: flex; justify-content: space-between; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .mg b { font-weight: 800; font-size: 17px; }
  .mg span { font-size: 13px; opacity: .75; }
  .lnk { background: none; border: 0; padding: 0; font: inherit; text-decoration: underline; cursor: pointer; }
  .go { background: var(--lime); border-bottom: 2px solid var(--ink); padding: 20px 16px 22px; display: grid; gap: 8px; }
  .go p { margin: 0; }
  .go-lab { font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
  .go-big { font-weight: 900; font-size: clamp(24px, 7vw, 36px); line-height: 1.05; text-transform: uppercase; }
  .go-cd { font-weight: 800; font-size: 18px; }
  .go-txt { font-size: 15px; max-width: 640px; }
  .go-btn { font-size: 18px; padding: 18px; margin-top: 6px; max-width: 520px; }
  .go.live .go-btn { box-shadow: 0 0 0 4px var(--lime), 0 0 0 7px var(--ink); }
  .go-two { display: grid; gap: 10px; max-width: 520px; }
  .dh { margin: 22px 0 0; font-size: 20px; }
  .edit { margin-top: 12px; display: block; }
  .add { display: block; width: 100%; background: transparent; color: var(--ink); cursor: pointer; font: inherit; margin-top: 14px; border: 2.5px dashed var(--ink); padding: 12px; text-align: center; font-weight: 800; font-size: 13px; text-transform: uppercase; border-radius: 4px; text-decoration: none; }
  @media (min-width: 700px) {
    .head { height: 210px; padding: 0 40px 26px; }
    .grid { grid-template-columns: 1.2fr 1fr; }
    .cell { padding: 26px 40px; }
    .cell + .cell { border-left: 2px solid var(--ink); }
    .go { padding: 26px 40px 28px; }
  }
</style>
