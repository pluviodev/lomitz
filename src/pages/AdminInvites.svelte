<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, type Edition } from '../lib/data';
  import { holdsSeats, newInviteCode, unpromisedSeats, unusedOf } from '../lib/core/invite.ts';
  import { formatDateTime } from '../lib/core/dates.ts';

  type Invite = {
    id: string; code: string; label: string; kind: 'orga' | 'returning' | 'normal'; max_uses: number | null; use_count: number;
    disabled: boolean; opens_at: string | null; open_mail_sent_at: string | null;
  };

  let edition = $state<Edition | null>(null);
  let invites = $state<Invite[]>([]);
  let regs = $state<{ status: string; invite_id: string | null }[]>([]);
  const free = $derived(edition ? unpromisedSeats(edition.capacity, regs, invites) : 0);
  let label = $state('');
  let kind = $state<'orga' | 'returning' | 'normal'>('normal');
  let maxUses = $state('');
  let opensAt = $state('');
  let editOpen = $state<string | null>(null);
  let editValue = $state('');
  let openMsg = $state<string | null>(null);

  /** datetime-local (Browserzeit) ↔ ISO */
  const toIso = (v: string) => (v ? new Date(v).toISOString() : null);
  function toLocal(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  let copied = $state<string | null>(null);
  let failed = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);

  const KIND_LABEL = { orga: 'Orga-Team', returning: 'Stammgast', normal: 'Normal' } as const;
  const base = location.origin + location.pathname;
  const linkOf = (c: string) => `${base}#/einladung/${c}`;

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    const { data } = await supabase.from('invites').select('id, code, label, kind, max_uses, use_count, disabled, opens_at, open_mail_sent_at')
      .eq('edition_id', edition!.id).order('created_at', { ascending: false });
    invites = (data ?? []) as Invite[];
    const { data: r } = await supabase.from('registrations').select('status, invite_id').eq('edition_id', edition!.id);
    regs = r ?? [];
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    const n = maxUses.trim() === '' ? null : Math.floor(Number(maxUses));
    if (n !== null && !(n >= 1)) { failed = 'Max. Anmeldungen: bitte eine Zahl ab 1.'; return; }
    if (holdsSeats({ kind })) {
      // Orga/Stammgast halten ihre Plätze fest – nicht mehr als frei sind
      if (n === null) { failed = 'Orga- und Stammgast-Links brauchen eine Höchstzahl.'; return; }
      await load();
      if (n > free) { failed = free ? free === 1 ? 'Es ist nur noch 1 Platz frei.' : `Es sind nur noch ${free} Plätze frei.` : 'Es sind keine Plätze mehr frei.'; return; }
    }
    const { error } = await supabase.from('invites').insert({
      edition_id: edition!.id, code: newInviteCode(), label: label.trim() || 'Einladung', kind, max_uses: n,
      opens_at: toIso(opensAt),
    });
    if (error) { failed = 'Anlegen hat nicht geklappt.'; return; }
    label = '';
    maxUses = '';
    opensAt = '';
    await load();
  }

  async function saveOpening(i: Invite) {
    openMsg = null;
    const { error } = await supabase.from('invites').update({ opens_at: toIso(editValue) }).eq('id', i.id);
    if (error) { openMsg = 'Speichern hat nicht geklappt.'; return; }
    editOpen = null;
    await load();
  }

  async function toggle(i: Invite) {
    failed = null;
    if (i.disabled && holdsSeats(i)) {
      await load();
      if (unusedOf(i) > free) { failed = `„${i.label}“ hat noch ${unusedOf(i)} offene Anmeldungen, frei sind aber nur ${free}. Erst einen anderen Link sperren.`; return; }
    }
    await supabase.from('invites').update({ disabled: !i.disabled }).eq('id', i.id);
    await load();
  }

  async function remove(i: Invite) {
    const { error } = await supabase.from('invites').delete().eq('id', i.id);
    confirmDel = null;
    if (error) { failed = 'Löschen hat nicht geklappt.'; return; }
    await load();
  }

  async function copy(i: Invite) {
    await navigator.clipboard.writeText(linkOf(i.code));
    copied = i.id;
    setTimeout(() => (copied = null), 1500);
  }
</script>

<Nav active="admin-invites" />
<main class="page">
  <h1 class="h-display">Einladungen</h1>
  <form class="new" onsubmit={create}>
    <div>
      <label class="label" for="lbl">Bezeichnung</label>
      <input id="lbl" class="input" placeholder="z. B. Stammgäste 2026" bind:value={label} />
    </div>
    <div>
      <span class="label">Typ</span>
      <div class="seg">
        <label class:on={kind === 'orga'}><input type="radio" bind:group={kind} value="orga" />Orga-Team</label>
        <label class:on={kind === 'returning'}><input type="radio" bind:group={kind} value="returning" />Stammgast</label>
        <label class:on={kind === 'normal'}><input type="radio" bind:group={kind} value="normal" />Normal</label>
      </div>
    </div>
    <div>
      <label class="label" for="opens">Verbindliche Anmeldung öffnet am</label>
      <input id="opens" class="input" type="datetime-local" bind:value={opensAt} />
      <p class="hint">Bis dahin ist die Anmeldung über den Link nur eine Vorab-Anmeldung. Kannst du auch später festlegen oder ändern. Orga-Team läuft genauso, wird nur als Orga markiert.</p>
    </div>
    <div>
      <label class="label" for="max">Max. Anmeldungen</label>
      {#if holdsSeats({ kind })}
        <input id="max" class="input" inputmode="numeric" placeholder={`höchstens ${free}`} bind:value={maxUses} />
        <p class="hint">Orga- und Stammgast-Links halten ihre Plätze fest. Noch frei: <b>{free} von {edition?.capacity ?? '–'}</b> – abgezogen sind alle mit Platz, Vorangemeldete aus Orga-/Stammgast-Links und deren ungenutzte Anmeldungen.</p>
      {:else}
        <input id="max" class="input" inputmode="numeric" placeholder="unbegrenzt" bind:value={maxUses} />
        <p class="hint">Vorab anmelden können sich beliebig viele. Bei der Freischaltung gilt: wer zuerst klickt – aktuell {free} Plätze, der Rest kommt auf die Warteliste.</p>
      {/if}
    </div>
    <button class="btn" type="submit">Link anlegen</button>
  </form>
  {#if failed}<p class="err">{failed}</p>{/if}

  <h2>Links</h2>
  {#each invites as i (i.id)}
    <div class="inv" class:off={i.disabled}>
      <div class="top">
        <b>{i.label}</b>
        <span class="tag" class:lime={i.kind !== 'normal'}>{KIND_LABEL[i.kind]}</span>
        {#if i.disabled}<span class="tag">gesperrt</span>{/if}
      </div>
      <code>{linkOf(i.code)}</code>
        <div class="opens">
          {#if editOpen === i.id}
            <input class="input" type="datetime-local" bind:value={editValue} aria-label="Verbindliche Anmeldung öffnet am" />
            <button class="lnk" onclick={() => saveOpening(i)}>Speichern</button>
            <button class="lnk" onclick={() => (editOpen = null)}>Abbrechen</button>
            {#if openMsg}<span class="err">{openMsg}</span>{/if}
          {:else}
            <span>Verbindlich ab: <b>{i.opens_at ? `${formatDateTime(i.opens_at)} Uhr` : 'noch nicht festgelegt'}</b>
              {#if i.open_mail_sent_at} · Mail ist raus{/if}</span>
            <button class="lnk" onclick={() => { editOpen = i.id; editValue = toLocal(i.opens_at); openMsg = null; }}>ändern</button>
          {/if}
        </div>
      <div class="bottom">
        <span>Genutzt: {i.use_count}{i.max_uses !== null ? ` von ${i.max_uses}` : ''}</span>
        <button class="lnk" onclick={() => copy(i)}>{copied === i.id ? 'Kopiert ✓' : 'Link kopieren'}</button>
        <button class="lnk" onclick={() => toggle(i)}>{i.disabled ? 'Entsperren' : 'Sperren'}</button>
        <button class="lnk" onclick={() => (confirmDel = i.id)}>Löschen</button>
      </div>
      {#if confirmDel === i.id}
        <div class="really">
          <span>Link „{i.label}“ löschen?{i.use_count ? ' Wer sich darüber angemeldet hat, bleibt angemeldet – Vorangemeldete können sich dann aber nicht mehr selbst verbindlich anmelden.' : ''}</span>
          <button class="lnk" onclick={() => remove(i)}>Ja, löschen</button>
          <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
        </div>
      {/if}
    </div>
  {:else}
    <p>Noch keine Links.</p>
  {/each}
</main>

<style>
  .new { display: grid; gap: 14px; max-width: 560px; }
  .seg { display: flex; }
  .seg label { flex: 1; text-align: center; border: 2.5px solid var(--ink); padding: 10px; font-weight: 800; cursor: pointer; }
  .seg label + label { border-left: 0; }
  .seg label.on { background: var(--ink); color: #fff; }
  .seg input { position: absolute; opacity: 0; pointer-events: none; }
  .inv { border-top: 4px solid var(--ink); padding: 12px 0 14px; }
  .inv.off { opacity: .55; }
  .top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  code { display: block; font-size: 13px; margin: 6px 0; word-break: break-all; }
  .opens { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; font-size: 14px; margin-bottom: 6px; }
  .opens .input { width: auto; padding: 8px 10px; }
  .hint { font-size: 13px; opacity: .75; margin: 6px 0 0; }
  .bottom { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; font-size: 14px; }
  .really { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin-top: 10px; padding: 8px 10px; background: rgba(207, 232, 74, .35); font-size: 14px; font-weight: 600; }
  .lnk { background: none; border: 0; padding: 0; font-weight: 800; text-decoration: underline; cursor: pointer; }
</style>
