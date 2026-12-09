<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, type Edition } from '../lib/data';
  import { GROUPS, GROUP_LABEL, recipientsFor, type Group, type RecipientRow } from '../lib/core/broadcast.ts';
  import { mailVars } from '../lib/core/mail.ts';
  import { renderTemplate } from '../lib/core/template.ts';

  let edition = $state<Edition | null>(null);
  let rows = $state<RecipientRow[]>([]);
  let group = $state<Group>('confirmed');
  let subject = $state('');
  let text = $state('Moin {name},\n\n\n\nBis bald!\nDie Lomitz-Orga');
  let asNews = $state(false);
  let confirm = $state(false);
  let sending = $state(false);
  let result = $state<string | null>(null);

  onMount(async () => {
    edition = await activeEdition();
    const { data } = await supabase.from('registrations')
      .select('profile_id, status, paid, is_orga, answers, amount, profiles(name, email, role)').eq('edition_id', edition.id);
    rows = (data ?? []) as unknown as RecipientRow[];
  });

  const list = $derived(recipientsFor(group, rows));
  const preview = $derived.by(() => {
    if (!edition || !list.length) return null;
    const r = list[0];
    const vars = mailVars(edition, {
      name: r.profiles.name, amount: Number(r.amount ?? edition.price_regular), portalLink: location.origin + location.pathname,
    });
    return { to: r.profiles.name, subject: renderTemplate(subject, vars), text: renderTemplate(text, vars) };
  });
  const people = (n: number) => `${n} ${n === 1 ? 'Person' : 'Personen'}`;

  async function send() {
    sending = true;
    const r = await callFunction<{ ok?: boolean; total?: number; sent?: number; failed?: number }>(
      'broadcast', { group, subject, text, as_news: asNews }).catch(() => ({ ok: false } as { ok?: boolean; total?: number; sent?: number; failed?: number }));
    sending = false;
    confirm = false;
    result = r.ok
      ? `Verschickt: ${r.sent} von ${r.total}.${r.failed ? ` ⚠ ${r.failed} fehlgeschlagen.` : ''}`
      : 'Das hat nicht geklappt.';
  }
</script>

<Nav active="admin-broadcast" />
<main class="page">
  <h1 class="h-display">Rundmail</h1>
  <div class="form">
    <label class="label" for="g">An</label>
    <select id="g" class="input" bind:value={group}>
      {#each GROUPS as g}<option value={g}>{GROUP_LABEL[g]} ({recipientsFor(g, rows).length})</option>{/each}
    </select>
    <label class="label" for="s">Betreff</label>
    <input id="s" class="input" bind:value={subject} />
    <label class="label" for="t">Text</label>
    <textarea id="t" class="input" rows="10" bind:value={text}></textarea>
    <p class="hint">Platzhalter: {'{name} {titel} {zeitraum} {betrag} {empfaenger} {iban} {verwendungszweck} {portal_link}'}</p>
    <label class="check"><input type="checkbox" bind:checked={asNews} /> zusätzlich als Neuigkeit veröffentlichen</label>
  </div>

  {#if preview}
    <h2>Vorschau (für {preview.to})</h2>
    <div class="preview"><b>{preview.subject}</b><pre>{preview.text}</pre></div>
  {/if}

  {#if result}<p class="notice" role="status">{result}</p>{/if}
  {#if !confirm}
    <button class="btn send" disabled={!list.length || !subject.trim() || !text.trim()} onclick={() => (confirm = true)}>
      An {people(list.length)} senden
    </button>
  {:else}
    <div class="really">
      <span>Wirklich an {people(list.length)} ({GROUP_LABEL[group]}) senden?</span>
      <button class="btn" disabled={sending} onclick={send}>{sending ? 'Sendet …' : 'Ja, senden'}</button>
      <button class="btn btn-o" disabled={sending} onclick={() => (confirm = false)}>Abbrechen</button>
    </div>
  {/if}
</main>

<style>
  .form { display: grid; gap: 6px; max-width: 680px; }
  .form .label { margin-top: 10px; }
  .hint { font-size: 13px; opacity: .75; margin: 4px 0 0; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 700; margin-top: 10px; }
  .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .preview { border: 2.5px solid var(--ink); padding: 14px; max-width: 680px; }
  .preview pre { font-family: var(--font); white-space: pre-wrap; margin: 10px 0 0; }
  .send { width: auto; padding: 13px 22px; margin-top: 20px; }
  .really { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 20px; padding: 12px; background: rgba(207, 232, 74, .35); font-weight: 600; max-width: 680px; }
  .really .btn { width: auto; padding: 10px 16px; }
</style>
