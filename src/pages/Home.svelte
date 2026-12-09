<script lang="ts">
  import { onMount } from 'svelte';
  import headImg from '../../assets/fotos/spielabend-verwaschen.jpg';
  import Nav from '../components/Nav.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, myRegistration, type Edition, type Registration } from '../lib/data';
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

  onMount(load);

  async function load() {
    try {
      edition = await activeEdition();
      reg = await myRegistration(edition.id);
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
  const feeApplies = $derived(edition ? cancelFeeApplies(new Date(), edition) : false);
</script>

{#if unreachable}
  <Unreachable />
{:else}
  <Nav active="home" />
  <header class="head" style={`background-image:url(${headImg})`}>
    <h1 class="h-display">Moin{name ? ` ${name.split(' ')[0]}` : ''}!</h1>
  </header>

  {#if !loading && edition}
    <div class="grid">
      <section class="cell">
        <div class="lab">Dein Status</div>
        {#if !reg}
          <p>Für {edition.title} bist du noch nicht angemeldet. Die Anmeldung läuft über einen Einladungslink der Orga.</p>
        {:else}
          <div class="st" class:off={reg.status === 'cancelled'}>{STATUS_LABEL[reg.status]}</div>
          {#if reg.status === 'registered'}<p class="hint">Die Orga meldet sich bald, ob du dabei bist.</p>{/if}
          {#if reg.status === 'waitlist'}<p class="hint">Sobald ein Platz frei wird, rückst du nach und bekommst eine Mail.</p>{/if}
          <div class="rows">
            <div class="row"><span>Zeitraum</span><b>{formatDateRange(edition.starts_on, edition.ends_on)}</b></div>
            <div class="row"><span>Beitrag</span><b>{formatEuro(amount)}</b></div>
            {#if reg.status === 'confirmed'}
              <div class="row"><span>Bezahlt</span><b>{reg.paid ? 'ja' : 'noch offen'}</b></div>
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
          {#if reg.status !== 'cancelled'}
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
        {#if reg && reg.status !== 'cancelled'}
          <a class="add" href="#/spiele/neu">+ Spiel eintragen</a>
        {/if}
        <a class="col" href="#/sammlung">Meine Sammlung →</a>
      </section>
    </div>
  {/if}
{/if}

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
  .col { display: inline-block; margin-top: 10px; font-weight: 800; font-size: 13px; }
  .add { display: block; margin-top: 14px; border: 2.5px dashed var(--ink); padding: 12px; text-align: center; font-weight: 800; font-size: 13px; text-transform: uppercase; border-radius: 4px; text-decoration: none; }
  @media (min-width: 700px) {
    .head { height: 210px; padding: 0 40px 26px; }
    .grid { grid-template-columns: 1.2fr 1fr; }
    .cell { padding: 26px 40px; }
    .cell + .cell { border-left: 2px solid var(--ink); }
  }
</style>
