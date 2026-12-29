<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadChoices, loadDuties, loadPool, type Edition } from '../lib/data';
  import { gameTitle } from '../lib/core/games.ts';
  import { buildQuestions } from '../lib/core/form.ts';
  import { answerText, dayText, rideText, exportTable, filterRows, rowAmount, toCsv, type ListFilter, type OrgaRow } from '../lib/core/participants.ts';
  import { formatEuro } from '../lib/core/money.ts';
  import { STATUS_ADMIN } from '../lib/core/types.ts';
  import { auth } from '../lib/session.svelte';

  let edition = $state<Edition | null>(null);
  let rows = $state<OrgaRow[]>([]);
  let f = $state<ListFilter>({ status: 'active', paid: 'all', cooking: false, children: false });
  let open = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    const { data } = await supabase.from('registrations').select('*, profiles(name, email)').eq('edition_id', edition.id);
    // Orga-Helfer sehen „Reserviert“ als „Dabei“, nur Admins sehen den Unterschied
    const isAdmin = auth.profile?.role === 'admin';
    const base = ((data ?? []) as OrgaRow[]).map((r) => (!isAdmin && r.status === 'reserved' ? { ...r, status: 'confirmed' as const } : r));
    const [duties, choices, pool] = await Promise.all([loadDuties(edition.id), loadChoices(base.map((r) => r.id)), loadPool(edition.id)]);
    rows = base.map((r) => ({
      ...r,
      duties_text: choices.filter((c) => c.registration_id === r.id).sort((a, b) => a.day.localeCompare(b.day))
        .map((c) => `${dayText(c.day).slice(0, 2)}: ${duties.find((d) => d.id === c.duty_id)?.name ?? 'nichts'}`).join(', '),
      games_text: pool.filter((g) => g.registration_id === r.id).map(gameTitle).join(', '),
    }));
  });

  const qs = $derived(edition ? buildQuestions(edition.form_config, edition) : []);
  const shown = $derived(filterRows(rows, f));
  const paidCount = $derived(shown.filter((r) => r.paid).length);

  async function togglePaid(r: OrgaRow) {
    const paid = !r.paid;
    const paid_at = paid ? new Date().toISOString() : null;
    const { error } = await supabase.from('registrations').update({ paid, paid_at }).eq('id', r.id);
    if (!error) rows = rows.map((x) => (x.id === r.id ? { ...x, paid, paid_at } : x));
  }

  function download() {
    const blob = new Blob([toCsv(exportTable(shown, qs, edition!))], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lomitz-${edition!.slug}-teilnehmer.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
</script>

<Nav active="orga-list" />
<main class="page">
  <h1 class="h-display">Teilnehmer</h1>
  <div class="filters">
    <select class="input" bind:value={f.status} aria-label="Status">
      <option value="active">Alle ohne Absagen</option>
      <option value="all">Alle</option>
      <option value="confirmed">Dabei</option>
      <option value="waitlist">Warteliste</option>
      {#if auth.profile?.role === 'admin'}<option value="reserved">Reserviert (Eckdaten offen)</option>{/if}
      <option value="registered">Vorangemeldet</option>
      <option value="expired">Verfallen</option>
      <option value="cancelled">Abgesagt</option>
    </select>
    <select class="input" bind:value={f.paid} aria-label="Bezahlt">
      <option value="all">bezahlt egal</option>
      <option value="yes">bezahlt</option>
      <option value="no">nicht bezahlt</option>
    </select>
    <label class="check"><input type="checkbox" bind:checked={f.cooking} /> Kochhilfe</label>
    <label class="check"><input type="checkbox" bind:checked={f.children} /> mit Kindern</label>
    <button class="btn btn-o" onclick={download} disabled={!shown.length}>CSV-Export</button>
  </div>
  <p class="count">{shown.length} Personen · {paidCount} bezahlt</p>

  {#each shown as r (r.id)}
    <div class="person">
      <div class="top">
        <button class="name" onclick={() => (open = open === r.id ? null : r.id)} aria-expanded={open === r.id}>
          <b>{r.profiles.name}</b>
          <span class="tag" class:lime={r.status === 'confirmed'}>{STATUS_ADMIN[r.status]}</span>
        </button>
        <label class="paid"><input type="checkbox" checked={r.paid} onchange={() => togglePaid(r)} />
          {formatEuro(rowAmount(r, edition!))} bezahlt</label>
      </div>
      {#if open === r.id}
        <div class="answers">
          <div class="row"><span>Mail</span><b>{r.profiles.email}</b></div>
          {#if r.arrival_day}<div class="row"><span>Anreise – Abreise</span><b>{dayText(r.arrival_day)} – {dayText(r.departure_day)}</b></div>{/if}
          {#if r.ride_mode}<div class="row"><span>Mitfahrt</span><b>{rideText(r)}</b></div>{/if}
          {#if r.duties_text}<div class="row"><span>Dienste</span><b>{r.duties_text}</b></div>{/if}
          {#if r.games_text}<div class="row"><span>Spiele</span><b>{r.games_text}</b></div>{/if}
          {#if r.leftover_choice}<div class="row"><span>Restgeld</span><b>{r.leftover_choice === 'refund' ? 'zurück' : 'spenden'}</b></div>{/if}
          {#each qs as q (q.key)}
            <div class="row"><span>{q.label}</span><b>{answerText(q, r.answers[q.key]) || '–'}</b></div>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <p class="muted">Keine Treffer.</p>
  {/each}
</main>

<style>
  .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 10px; }
  .filters .input { width: auto; padding: 9px 10px; }
  .filters .btn { width: auto; padding: 10px 16px; font-size: 12px; }
  .check { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 14px; }
  .count { font-weight: 700; font-size: 14px; }
  .person { border-top: 2px solid var(--ink); padding: 10px 0; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .name { background: none; border: 0; padding: 0; cursor: pointer; text-align: left; display: flex; gap: 8px; align-items: center; font-size: 16px; }
  .paid { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 14px; white-space: nowrap; }
  .paid input, .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .answers { max-width: 560px; margin-top: 8px; }
  .muted { opacity: .7; }
</style>
