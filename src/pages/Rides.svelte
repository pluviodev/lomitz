<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, myRegistration, type Registration, type RideRequest } from '../lib/data';
  import { formatDateTime, formatDayLabel } from '../lib/core/dates.ts';

  type Entry = {
    reg_id: string; name: string; ride_mode: 'car' | 'seek'; ride_from: string; ride_seats: number | null;
    seats_free: number | null; arrival_day: string | null; departure_day: string | null; mine: boolean;
  };
  type Msg = { id: string; request_id: string; body: string; created_at: string; author: string; mine: boolean };

  let reg = $state<Registration | null>(null);
  let board = $state<Entry[]>([]);
  let requests = $state<RideRequest[]>([]);
  let messages = $state<Msg[]>([]);
  let ready = $state(false);
  let asking = $state<string | null>(null);
  let askText = $state('');
  let open = $state<string | null>(null);
  let reply = $state('');
  let busy = $state(false);
  let msg = $state<string | null>(null);

  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');
  const dabei = $derived(reg?.status === 'confirmed');
  const cars = $derived(board.filter((b) => b.ride_mode === 'car'));
  const seekers = $derived(board.filter((b) => b.ride_mode === 'seek'));

  const ERR: Record<string, string> = {
    full: 'Das Auto ist inzwischen voll.',
    exists: 'Dazu gibt es schon eine Anfrage.',
    bad_pair: 'Passt nicht: Anfragen gehen nur zwischen Auto und Suchenden.',
  };

  onMount(async () => {
    const ed = await activeEdition();
    reg = await myRegistration(ed.id);
    await load();
    ready = true;
  });

  async function load() {
    const [b, r, m] = await Promise.all([
      supabase.from('ride_board').select('*'),
      supabase.from('my_ride_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('ride_message_list').select('*').order('created_at'),
    ]);
    board = ((b.data ?? []) as Entry[]).sort((x, y) => x.ride_from.localeCompare(y.ride_from, 'de'));
    requests = (r.data ?? []) as RideRequest[];
    messages = (m.data ?? []) as Msg[];
  }

  const active = (q: RideRequest) => q.status === 'open' || q.status === 'accepted';
  const requestWith = (regId: string) => requests.find((q) => active(q) && (q.from_reg === regId || q.to_reg === regId));
  // Anfragen nur zwischen Auto und Suchenden
  const canAsk = (e: Entry) => !e.mine && dabei && !requestWith(e.reg_id)
    && ((reg?.ride_mode === 'seek' && e.ride_mode === 'car' && (e.seats_free ?? 0) > 0) || (reg?.ride_mode === 'car' && e.ride_mode === 'seek'));

  function explain(error: { message: string } | null): string | null {
    if (!error) return null;
    const k = Object.keys(ERR).find((c) => error.message.includes(c));
    return k ? ERR[k] : 'Das hat nicht geklappt.';
  }

  async function send(e: Entry) {
    busy = true;
    const { data, error } = await supabase.rpc('ride_request', { p_to: e.reg_id, p_message: askText });
    busy = false;
    msg = explain(error) ?? `Anfrage an ${e.name} ist raus – ${e.name} sieht sie im Portal unter „Mitfahren“.`;
    if (!error) { asking = null; askText = ''; open = data as string; }
    await load();
  }

  async function answer(q: RideRequest, status: 'accepted' | 'declined' | 'withdrawn') {
    busy = true;
    const { error } = await supabase.rpc('ride_answer', { p_request: q.id, p_status: status });
    busy = false;
    msg = explain(error);
    await load();
  }

  async function write(q: RideRequest) {
    if (!reply.trim()) return;
    busy = true;
    const { error } = await supabase.from('ride_messages').insert({ request_id: q.id, author_reg: reg!.id, body: reply.trim().slice(0, 2000) });
    busy = false;
    if (error) { msg = 'Senden hat nicht geklappt.'; return; }
    reply = '';
    await load();
  }

  const STATUS = { open: 'offen', accepted: 'zugesagt', declined: 'abgelehnt', withdrawn: 'zurückgezogen' } as const;
  const day = (d: string | null) => (d ? formatDayLabel(d).split(',')[0] : '?');
</script>

<Nav active="rides" />
<main class="page">
  <h1 class="h-display">Mitfahren</h1>
  {#if !ready}
    <p>Lädt …</p>
  {:else if !dabei && !isOrga}
    <p class="notice">Die Mitfahrbörse siehst du, sobald du dabei bist.</p>
  {:else}
    {#if dabei}
      <p class="me">
        {#if reg?.ride_mode === 'car'}Du fährst ab <b>{reg.ride_from}</b> mit {reg.ride_seats} freien Plätzen.
        {:else if reg?.ride_mode === 'seek'}Du suchst eine Mitfahrt ab <b>{reg.ride_from}</b>.
        {:else if reg?.ride_mode === 'self'}Du kommst selbst hin.
        {:else}Du hast noch nicht angegeben, wie du hinkommst.{/if}
        <a href="#/">ändern in deinen Eckdaten</a>
      </p>
    {/if}
    {#if msg}<p class="notice" role="status">{msg}</p>{/if}

    {#if requests.length}
      <h2>Deine Anfragen</h2>
      {#each requests as q (q.id)}
        {@const thread = messages.filter((m) => m.request_id === q.id)}
        <div class="req" class:off={!active(q)}>
          <div class="top">
            <b>{q.outgoing ? 'an' : 'von'} {q.other_name}</b>
            <span class="meta">{q.other_mode === 'car' ? 'Auto' : 'sucht'} ab {q.other_from}</span>
            <span class="tag" class:lime={q.status === 'accepted'}>{STATUS[q.status]}</span>
          </div>
          <div class="acts">
            {#if !q.outgoing && q.status === 'open'}
              <button class="btn" disabled={busy} onclick={() => answer(q, 'accepted')}>Zusagen</button>
              <button class="btn btn-o" disabled={busy} onclick={() => answer(q, 'declined')}>Ablehnen</button>
            {/if}
            {#if active(q) && (q.outgoing || q.status === 'accepted')}
              <button class="lnk" disabled={busy} onclick={() => answer(q, 'withdrawn')}>{q.status === 'accepted' ? 'absagen' : 'zurückziehen'}</button>
            {/if}
            <button class="lnk" onclick={() => (open = open === q.id ? null : q.id)}>Nachrichten ({thread.length})</button>
          </div>
          {#if open === q.id}
            <div class="thread">
              {#each thread as m (m.id)}
                <p class="m" class:mine={m.mine}><b>{m.mine ? 'Du' : m.author}</b> · {formatDateTime(m.created_at)}<br />{m.body}</p>
              {:else}
                <p class="meta">Noch keine Nachrichten.</p>
              {/each}
              {#if active(q)}
                <form class="say" onsubmit={(e) => { e.preventDefault(); write(q); }}>
                  <textarea class="input" rows="2" maxlength="2000" placeholder="z. B. Treffpunkt, Uhrzeit, Spritkosten" bind:value={reply}></textarea>
                  <button class="btn" type="submit" disabled={busy || !reply.trim()}>Senden</button>
                </form>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    {/if}

    <h2>Autos ({cars.length})</h2>
    {#each cars as e (e.reg_id)}
      <div class="entry">
        <div><b>{e.name}{e.mine ? ' (du)' : ''}</b> · ab {e.ride_from}</div>
        <div class="meta">Hin {day(e.arrival_day)} · zurück {day(e.departure_day)} · {e.seats_free ?? 0} von {e.ride_seats} Plätzen frei</div>
        {#if canAsk(e)}
          {#if asking === e.reg_id}
            <form class="say" onsubmit={(ev) => { ev.preventDefault(); send(e); }}>
              <textarea class="input" rows="2" maxlength="2000" placeholder="Nachricht (optional)" bind:value={askText}></textarea>
              <button class="btn" type="submit" disabled={busy}>Anfrage senden</button>
            </form>
          {:else}
            <button class="btn btn-o small" onclick={() => (asking = e.reg_id)}>Mitfahrt anfragen</button>
          {/if}
        {:else if !e.mine && dabei && reg?.ride_mode === 'seek' && !requestWith(e.reg_id) && (e.seats_free ?? 0) <= 0}
          <p class="meta">Keine Plätze frei, Anfragen gehen erst wieder, wenn {e.name} Plätze freigibt.</p>
        {:else if !e.mine && dabei && reg?.ride_mode !== 'seek' && !requestWith(e.reg_id)}
          <p class="meta">Anfragen kannst du stellen, wenn du in deinen Eckdaten „Ich suche eine Mitfahrgelegenheit“ wählst.</p>
        {/if}
      </div>
    {:else}
      <p class="muted">Noch niemand bietet Plätze an.</p>
    {/each}

    <h2>Suchen eine Mitfahrt ({seekers.length})</h2>
    {#each seekers as e (e.reg_id)}
      <div class="entry">
        <div><b>{e.name}{e.mine ? ' (du)' : ''}</b> · ab {e.ride_from}</div>
        <div class="meta">Hin {day(e.arrival_day)} · zurück {day(e.departure_day)}</div>
        {#if canAsk(e)}
          {#if asking === e.reg_id}
            <form class="say" onsubmit={(ev) => { ev.preventDefault(); send(e); }}>
              <textarea class="input" rows="2" maxlength="2000" placeholder="Nachricht (optional)" bind:value={askText}></textarea>
              <button class="btn" type="submit" disabled={busy}>Angebot senden</button>
            </form>
          {:else}
            <button class="btn btn-o small" onclick={() => (asking = e.reg_id)}>Mitnehmen anbieten</button>
          {/if}
        {:else if !e.mine && dabei && reg?.ride_mode !== 'car' && !requestWith(e.reg_id)}
          <p class="meta">Mitnehmen anbieten kannst du, wenn du in deinen Eckdaten „Ich fahre mit dem Auto“ wählst.</p>
        {/if}
      </div>
    {:else}
      <p class="muted">Gerade sucht niemand.</p>
    {/each}
  {/if}
</main>

<style>
  .me { max-width: 680px; }
  .me a { font-weight: 700; font-size: 14px; margin-left: 4px; }
  .req, .entry { border-top: 2px solid var(--ink); padding: 12px 0; display: grid; gap: 6px; }
  .req.off { opacity: .6; }
  .top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .meta { font-size: 13px; opacity: .75; }
  .acts { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .acts .btn { width: auto; padding: 10px 14px; font-size: 12px; }
  .btn.small { width: auto; padding: 10px 14px; font-size: 12px; justify-self: start; }
  .thread { background: rgba(207, 232, 74, .18); padding: 10px 12px; border-radius: 4px; display: grid; gap: 8px; }
  .m { margin: 0; font-size: 14px; white-space: pre-wrap; }
  .m.mine { opacity: .85; }
  .say { display: grid; gap: 8px; max-width: 560px; }
  .say .btn { width: auto; justify-self: start; padding: 10px 16px; }
  .muted { opacity: .7; }
  .lnk { background: none; border: 0; padding: 8px 0; font: inherit; font-weight: 700; font-size: 13px; text-decoration: underline; cursor: pointer; }
</style>
