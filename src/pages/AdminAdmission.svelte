<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, type Edition, type Registration } from '../lib/data';
  import { freeSeats, hasPriority, nextFromWaitlist, sortForAdmission } from '../lib/core/admission.ts';
  import { STATUS_ADMIN, type RegStatus } from '../lib/core/types.ts';
  import { formatDateTime } from '../lib/core/dates.ts';
  import { lastMailProblem, type MailLogRow } from '../lib/core/mail.ts';

  type Row = Registration & { profiles: { name: string; email: string } };

  let edition = $state<Edition | null>(null);
  let regs = $state<Row[]>([]);
  let busy = $state<string | null>(null);
  let message = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);
  let logs = $state<MailLogRow[]>([]);

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    const { data } = await supabase.from('registrations').select('*, profiles(name, email)').eq('edition_id', edition!.id);
    regs = (data ?? []) as Row[];
    const { data: ml } = await supabase.from('mail_log').select('to_profile_id, kind, error, sent_at').eq('edition_id', edition!.id);
    logs = (ml ?? []) as MailLogRow[];
  }

  const problemOf = (r: Row) => lastMailProblem(logs, r.profile_id);

  async function resend(r: Row) {
    busy = r.id;
    const res = await callFunction<{ ok?: boolean; mail?: string }>('set-status', { registration_id: r.id, resend: true });
    busy = null;
    message = res.mail === 'sent' ? `Mail an ${r.profiles.name} ist raus.` : '⚠ Mail ging wieder nicht raus.';
    await load();
  }

  const sorted = $derived(edition ? sortForAdmission(regs, edition) : []);
  const cancelled = $derived(regs.filter((r) => r.status === 'cancelled'));
  const free = $derived(edition ? freeSeats(regs, edition) : 0);
  const suggestion = $derived(edition ? nextFromWaitlist(regs, edition) : null);

  async function removeReg(r: Row) {
    const { error } = await supabase.from('registrations').delete().eq('id', r.id);
    confirmDel = null;
    message = error ? 'Löschen hat nicht geklappt.' : `Anmeldung von ${r.profiles.name} gelöscht.`;
    await load();
  }

  async function setStatus(r: Row, status: Exclude<RegStatus, 'cancelled'>) {
    busy = r.id;
    message = null;
    const res = await callFunction<{ ok?: boolean; mail?: string; error?: string }>('set-status', { registration_id: r.id, status });
    busy = null;
    if (!res.ok) { message = 'Das hat nicht geklappt.'; return; }
    const mailText = res.mail === 'sent' ? 'Mail ist raus.' : res.mail === 'failed' ? '⚠ Mail konnte nicht verschickt werden.' : '';
    message = `${r.profiles.name}: ${STATUS_ADMIN[status]}. ${mailText}`;
    await load();
  }
</script>

<Nav active="admin-admission" />
<main class="page">
  <h1 class="h-display">Zusagen</h1>
  {#if edition}
    <p class="free"><b>Frei: {free} von {edition.capacity}</b></p>
    {#if suggestion}
      <p class="notice">Platz frei – Vorschlag: <b>{suggestion.profiles.name}</b>
        ({STATUS_ADMIN[suggestion.status]}{hasPriority(suggestion, edition) ? ', Stammgast in Frist' : ''})</p>
    {/if}
    {#if message}<p class="notice" role="status">{message}</p>{/if}

    <h2>Reihenfolge nach Regel</h2>
    <p class="expl">Orga-Team zuerst, dann Stammgäste, die sich bis {edition.returning_deadline?.split('-').reverse().join('.') ?? '–'} angemeldet haben; danach alle nach Anmeldezeit.</p>
    {#each sorted as r, i (r.id)}
      <div class="reg">
        <div class="who">
          <span class="nr">{i + 1}</span>
          <div>
            <b>{r.profiles.name}</b>
            {#if r.is_orga}<span class="tag lime">Orga</span>{:else if hasPriority(r, edition)}<span class="tag lime">Stammgast</span>{:else if r.is_returning}<span class="tag">Stammgast, nach Frist</span>{/if}
            <div class="meta">{formatDateTime(r.registered_at)} · {r.profiles.email}</div>
            {#if problemOf(r)}
              <div class="mailerr">⚠ Mail ging nicht raus ({problemOf(r)?.error})
                {#if r.status === 'confirmed' || r.status === 'waitlist'}
                  <button class="lnk" disabled={busy === r.id} onclick={() => resend(r)}>erneut senden</button>
                {:else}– bitte selbst Bescheid geben{/if}
              </div>
            {/if}
          </div>
          <span class="tag" class:lime={r.status === 'confirmed'}>{STATUS_ADMIN[r.status]}</span>
        </div>
        <div class="acts">
          <button class="btn" disabled={busy === r.id || r.status === 'confirmed'} onclick={() => setStatus(r, 'confirmed')}>Dabei</button>
          <button class="btn btn-o" disabled={busy === r.id || r.status === 'waitlist'} onclick={() => setStatus(r, 'waitlist')}>Warteliste</button>
          {#if r.status !== 'registered'}
            <button class="lnk" disabled={busy === r.id} onclick={() => setStatus(r, 'registered')}>zurücksetzen</button>
          {/if}
          <button class="lnk" onclick={() => (confirmDel = r.id)}>löschen</button>
        </div>
        {#if confirmDel === r.id}
          <div class="really">
            <span>Anmeldung von {r.profiles.name} löschen? Eingetragene Spiele fallen mit weg, der Account bleibt.</span>
            <button class="lnk" onclick={() => removeReg(r)}>Ja, löschen</button>
            <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
          </div>
        {/if}
      </div>
    {:else}
      <p>Noch keine Anmeldungen.</p>
    {/each}

    {#if cancelled.length}
      <h2>Abgesagt</h2>
      {#each cancelled as r (r.id)}
        <div class="reg off">
          <b>{r.profiles.name}</b> <span class="meta">abgesagt {r.cancelled_at ? formatDateTime(r.cancelled_at) : ''}</span>
          <button class="lnk" onclick={() => (confirmDel = r.id)}>löschen</button>
          {#if confirmDel === r.id}
            <div class="really">
              <span>Anmeldung von {r.profiles.name} löschen?</span>
              <button class="lnk" onclick={() => removeReg(r)}>Ja, löschen</button>
              <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  {/if}
</main>

<style>
  .free { font-size: 18px; margin: 0 0 12px; }
  .expl { font-size: 14px; opacity: .75; margin-top: -4px; }
  .reg { border-top: 2px solid var(--ink); padding: 12px 0; }
  .reg.off { opacity: .6; }
  .who { display: grid; grid-template-columns: 28px 1fr auto; gap: 10px; align-items: start; }
  .nr { font-weight: 900; font-size: 18px; }
  .meta { font-size: 13px; opacity: .7; }
  .acts { display: flex; gap: 8px; margin-top: 10px; align-items: center; }
  .acts .btn { width: auto; padding: 9px 14px; font-size: 12px; }
  .mailerr { font-size: 13px; font-weight: 700; color: #9b1c1c; margin-top: 4px; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; }
  .tag { margin-left: 6px; }
  .really { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin-top: 10px; padding: 8px 10px; background: rgba(207, 232, 74, .35); font-size: 14px; font-weight: 600; }
</style>
