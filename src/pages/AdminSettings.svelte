<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, type Edition } from '../lib/data';
  import { normalizeIban, validateEdition, type EditionForm } from '../lib/core/settings.ts';
  import { makeQuestion } from '../lib/core/form.ts';
  import { DEFAULT_MAILS } from '../lib/core/mail.ts';
  import type { FormConfig, MailKind, MailTemplate, QuestionType } from '../lib/core/types.ts';

  let edition = $state<Edition | null>(null);
  let f = $state<EditionForm | null>(null);
  let reducedOn = $state(false);
  let errors = $state<Record<string, string>>({});
  let msg = $state<{ ok: boolean; text: string } | null>(null);

  let cfg = $state<FormConfig | null>(null);
  let qLabel = $state('');
  let qType = $state<QuestionType>('text');
  let qOptions = $state('');
  let qRequired = $state(false);
  let qError = $state<string | null>(null);
  let qMsg = $state<string | null>(null);

  const KINDS: { kind: MailKind; label: string }[] = [
    { kind: 'registered', label: 'Vorab-Anmeldung eingegangen' },
    { kind: 'open', label: 'Verbindliche Anmeldung ist offen' },
    { kind: 'reserved', label: 'Platz reserviert (eine Woche für Eckdaten)' },
    { kind: 'confirmed', label: 'Du bist dabei (mit Kontodaten)' },
    { kind: 'waitlist', label: 'Warteliste' },
    { kind: 'expired', label: 'Reservierung verfallen' },
    { kind: 'reminder', label: 'Erinnerung vor dem Wochenende' },
  ];
  let mails = $state<Record<MailKind, MailTemplate> | null>(null);
  let mailMsg = $state<string | null>(null);

  onMount(async () => {
    const e = await activeEdition();
    edition = e;
    prefillNew();
    f = {
      title: e.title, starts_on: e.starts_on, ends_on: e.ends_on, location: e.location, address: e.address,
      capacity: e.capacity, price_regular: Number(e.price_regular),
      price_reduced: e.price_reduced === null ? null : Number(e.price_reduced), reduced_label: e.reduced_label,
      returning_deadline: e.returning_deadline, cancel_fee_after: e.cancel_fee_after,
      bank_recipient: e.bank_recipient, bank_iban: e.bank_iban, payment_reference_pattern: e.payment_reference_pattern,
      reminder_days_before: e.reminder_days_before, info_md: e.info_md, faq_md: e.faq_md,
    };
    reducedOn = e.price_reduced !== null;
    cfg = e.form_config;
    mails = Object.fromEntries((Object.keys(DEFAULT_MAILS) as MailKind[])
      .map((k) => [k, e.mail_templates?.[k] ?? { ...DEFAULT_MAILS[k] }])) as Record<MailKind, MailTemplate>;
  });

  async function saveEdition(ev: SubmitEvent) {
    ev.preventDefault();
    msg = null;
    const form: EditionForm = {
      ...f!,
      price_reduced: reducedOn ? Number(f!.price_reduced ?? 0) : null,
      returning_deadline: f!.returning_deadline || null,
      cancel_fee_after: f!.cancel_fee_after || null,
      bank_iban: normalizeIban(f!.bank_iban),
    };
    errors = validateEdition(form);
    if (Object.keys(errors).length) { msg = { ok: false, text: 'Bitte die markierten Felder prüfen.' }; return; }
    const { error } = await supabase.from('editions').update(form).eq('id', edition!.id);
    msg = error ? { ok: false, text: 'Speichern hat nicht geklappt.' } : { ok: true, text: 'Gespeichert.' };
    if (!error) f = form;
  }

  async function saveCfg(next: FormConfig): Promise<boolean> {
    const { error } = await supabase.from('editions').update({ form_config: next }).eq('id', edition!.id);
    if (error) { qMsg = 'Speichern hat nicht geklappt.'; return false; }
    cfg = next;
    qMsg = 'Gespeichert.';
    return true;
  }

  async function addQuestion(ev: SubmitEvent) {
    ev.preventDefault();
    const r = makeQuestion(crypto.randomUUID().slice(0, 8), qLabel, qType, qOptions, qRequired);
    qError = r.error ?? null;
    if (!r.question) return;
    if (await saveCfg({ ...cfg!, custom: [...cfg!.custom, r.question] })) {
      qLabel = ''; qOptions = ''; qRequired = false; qType = 'text';
    }
  }

  async function saveMails() {
    const { error } = await supabase.from('editions').update({ mail_templates: mails }).eq('id', edition!.id);
    mailMsg = error ? 'Speichern hat nicht geklappt.' : 'Mail-Texte gespeichert.';
  }

  let nSlug = $state('');
  let nTitle = $state('');
  let nStart = $state('');
  let nEnd = $state('');
  let nConfirm = $state(false);
  let nMsg = $state<string | null>(null);

  function prefillNew() {
    const next = String(Number(edition!.starts_on.slice(0, 4)) + 1);
    nSlug = next;
    nTitle = edition!.title.replace(/\d{4}/, next);
    nStart = next + edition!.starts_on.slice(4);
    nEnd = next + edition!.ends_on.slice(4);
  }

  async function createEdition() {
    nMsg = null;
    if (!nSlug.trim() || !nTitle.trim() || !nStart || !nEnd || nEnd < nStart) { nMsg = 'Bitte Kurzname, Titel und gültigen Zeitraum eintragen.'; return; }
    const { error } = await supabase.rpc('new_edition', {
      p_source: edition!.id, p_slug: nSlug, p_title: nTitle, p_starts: nStart, p_ends: nEnd, p_activate: true,
    });
    if (error) { nMsg = error.code === '23505' ? 'Den Kurznamen gibt es schon.' : 'Anlegen hat nicht geklappt.'; nConfirm = false; return; }
    location.reload();
  }

  const TYPES: { t: QuestionType; l: string }[] = [{ t: 'text', l: 'Text' }, { t: 'bool', l: 'Ja/Nein' }, { t: 'choice', l: 'Auswahl' }];
  const TYPE_LABEL: Record<QuestionType, string> = { text: 'Text', bool: 'Ja/Nein', choice: 'Auswahl' };
  const FIXED: { key: keyof FormConfig['fixed']; label: string }[] = [
    { key: 'cooking', label: 'Kochhilfe' }, { key: 'children', label: 'Kinder' },
    { key: 'reduced', label: 'Ermäßigung' }, { key: 'notes', label: 'Anmerkungen' },
  ];
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Einstellungen</h1>
  <AdminTabs active="settings" />

  {#if f && cfg && mails}
    <form onsubmit={saveEdition} novalidate>
      <h2>Ausgabe</h2>
      <label class="label" for="t">Titel</label>
      <input id="t" class="input" bind:value={f.title} />
      {#if errors.title}<p class="err">{errors.title}</p>{/if}
      <div class="two">
        <div><label class="label" for="s">Start</label><input id="s" class="input" type="date" bind:value={f.starts_on} />
          {#if errors.starts_on}<p class="err">{errors.starts_on}</p>{/if}</div>
        <div><label class="label" for="e">Ende</label><input id="e" class="input" type="date" bind:value={f.ends_on} />
          {#if errors.ends_on}<p class="err">{errors.ends_on}</p>{/if}</div>
      </div>
      <div class="two">
        <div><label class="label" for="l">Ort</label><input id="l" class="input" bind:value={f.location} /></div>
        <div><label class="label" for="a">Adresse</label><input id="a" class="input" bind:value={f.address} /></div>
      </div>
      <div class="two">
        <div><label class="label" for="c">Plätze</label><input id="c" class="input" type="number" min="0" bind:value={f.capacity} />
          {#if errors.capacity}<p class="err">{errors.capacity}</p>{/if}</div>
        <div><label class="label" for="r">Erinnerung (Tage vorher)</label><input id="r" class="input" type="number" min="0" bind:value={f.reminder_days_before} />
          {#if errors.reminder_days_before}<p class="err">{errors.reminder_days_before}</p>{/if}</div>
      </div>
      <div class="two">
        <div><label class="label" for="rd">Stammgast-Frist</label><input id="rd" class="input" type="date" bind:value={f.returning_deadline} /></div>
        <div><label class="label" for="cf">Absage-Stichtag (danach Kosten)</label><input id="cf" class="input" type="date" bind:value={f.cancel_fee_after} /></div>
      </div>

      <h2>Preise</h2>
      <div class="two">
        <div><label class="label" for="pr">Normalpreis (€)</label><input id="pr" class="input" type="number" min="0" step="0.5" bind:value={f.price_regular} />
          {#if errors.price_regular}<p class="err">{errors.price_regular}</p>{/if}</div>
        <div>
          <label class="check"><input type="checkbox" bind:checked={reducedOn} /> Ermäßigung anbieten</label>
          {#if reducedOn}
            <input class="input" type="number" min="0" step="0.5" placeholder="Betrag €" aria-label="Ermäßigter Betrag" bind:value={f.price_reduced} />
            <input class="input mt" placeholder="für wen, z. B. Studierende" aria-label="Ermäßigung für" bind:value={f.reduced_label} />
            {#if errors.price_reduced}<p class="err">{errors.price_reduced}</p>{/if}
            {#if errors.reduced_label}<p class="err">{errors.reduced_label}</p>{/if}
          {/if}
        </div>
      </div>

      <h2>Bankdaten</h2>
      <label class="label" for="br">Empfänger</label>
      <input id="br" class="input" bind:value={f.bank_recipient} />
      <label class="label mt" for="bi">IBAN</label>
      <input id="bi" class="input" bind:value={f.bank_iban} autocomplete="off" />
      {#if errors.bank_iban}<p class="err">{errors.bank_iban}</p>{/if}
      <label class="label mt" for="vz">Verwendungszweck</label>
      <input id="vz" class="input" bind:value={f.payment_reference_pattern} />
      <p class="hint">Platzhalter: {'{jahr}'}, {'{name}'}, {'{titel}'}</p>

      <h2>Texte</h2>
      <label class="label" for="im">Infotext (Anfahrt, Mitbringen …)</label>
      <textarea id="im" class="input" rows="8" bind:value={f.info_md}></textarea>
      <p class="hint">Markdown: ## Überschrift, **fett**, - Liste, [Linktext](https://…). FAQ, Hausordnung und Checklisten pflegst du im Reiter „FAQ &amp; Haus“.</p>

      <button class="btn save" type="submit">Einstellungen speichern</button>
      {#if msg}<p class={msg.ok ? 'notice' : 'err'} role="status">{msg.text}</p>{/if}
    </form>

    <h2>Formularfragen</h2>
    <form class="box" onsubmit={addQuestion} novalidate>
      <label class="label" for="ql">Neue Frage</label>
      <input id="ql" class="input" bind:value={qLabel} placeholder="z. B. Wie reist du an?" />
      <div class="chips" role="radiogroup" aria-label="Typ">
        {#each TYPES as ty}
          <label class="chip" class:on={qType === ty.t}><input type="radio" name="qt" value={ty.t} bind:group={qType} />{ty.l}</label>
        {/each}
      </div>
      {#if qType === 'choice'}
        <input class="input" bind:value={qOptions} placeholder="Optionen, mit Komma getrennt" aria-label="Optionen" />
      {/if}
      {#if qType !== 'bool'}<label class="check"><input type="checkbox" bind:checked={qRequired} /> Pflichtfeld</label>{/if}
      <button class="btn" type="submit">Frage hinzufügen</button>
      {#if qError}<p class="err">{qError}</p>{/if}
    </form>
    <div class="qlist">
      {#each FIXED as fx}
        <label class="check"><input type="checkbox" checked={cfg.fixed[fx.key]}
          onchange={(ev) => saveCfg({ ...cfg!, fixed: { ...cfg!.fixed, [fx.key]: ev.currentTarget.checked } })} />
          {fx.label} <span class="tag">fest</span></label>
      {/each}
      {#each cfg.custom as q (q.id)}
        <div class="q">
          <span><b>{q.label}</b> <span class="tag">{TYPE_LABEL[q.type]}</span>{q.required ? ' *' : ''}
            {#if q.options}<small>({q.options.join(', ')})</small>{/if}</span>
          <button class="lnk" onclick={() => saveCfg({ ...cfg!, custom: cfg!.custom.filter((x) => x.id !== q.id) })}>entfernen</button>
        </div>
      {/each}
      {#if qMsg}<p class="notice" role="status">{qMsg}</p>{/if}
    </div>

    <h2>Mail-Texte</h2>
    <p class="hint">Platzhalter: {'{name} {titel} {zeitraum} {ort} {betrag} {empfaenger} {iban} {verwendungszweck} {portal_link} {login_link} {freischaltung} {frist}'}</p>
    {#each KINDS as k (k.kind)}
      <div class="box">
        <span class="label">{k.label}</span>
        <input class="input" bind:value={mails[k.kind].subject} aria-label="Betreff {k.label}" />
        <textarea class="input" rows="7" bind:value={mails[k.kind].body} aria-label="Text {k.label}"></textarea>
        <button class="lnk" onclick={() => (mails![k.kind] = { ...DEFAULT_MAILS[k.kind] })}>Standardtext wiederherstellen</button>
      </div>
    {/each}
    <button class="btn save" onclick={saveMails}>Mail-Texte speichern</button>
    {#if mailMsg}<p class="notice" role="status">{mailMsg}</p>{/if}

    <h2>Neue Ausgabe</h2>
    <div class="box">
      <p class="hint">Legt die nächste Ausgabe an und macht sie aktiv. Übernommen werden Einstellungen, Bankdaten, Texte, Formularfragen, Mail-Texte und der Ablaufplan (auf die neuen Tage verschoben). Anmeldungen, Einladungslinks und mitgebrachte Spiele starten leer; Sammlungen und Accounts bleiben. Die alte Ausgabe bleibt für Admins gespeichert.</p>
      <div class="two">
        <div><label class="label" for="ns">Kurzname</label><input id="ns" class="input" bind:value={nSlug} /></div>
        <div><label class="label" for="nt2">Titel</label><input id="nt2" class="input" bind:value={nTitle} /></div>
        <div><label class="label" for="na">Start</label><input id="na" class="input" type="date" bind:value={nStart} /></div>
        <div><label class="label" for="ne">Ende</label><input id="ne" class="input" type="date" bind:value={nEnd} /></div>
      </div>
      {#if !nConfirm}
        <button class="btn" onclick={() => (nConfirm = true)}>Neue Ausgabe anlegen</button>
      {:else}
        <p><b>Wirklich?</b> Danach ist „{nTitle}“ aktiv und „{edition?.title}“ archiviert.</p>
        <div class="row-btns">
          <button class="btn" onclick={createEdition}>Ja, anlegen</button>
          <button class="btn btn-o" onclick={() => (nConfirm = false)}>Abbrechen</button>
        </div>
      {/if}
      {#if nMsg}<p class="err" role="alert">{nMsg}</p>{/if}
    </div>
  {/if}
</main>

<style>
  form, .qlist, .box { max-width: 680px; }
  .two { display: grid; gap: 12px; margin-top: 14px; }
  @media (min-width: 700px) { .two { grid-template-columns: 1fr 1fr; } }
  .mt { margin-top: 12px; }
  form > .label { margin-top: 14px; }
  .hint { font-size: 13px; opacity: .75; margin: 6px 0 0; }
  .save { margin-top: 24px; width: auto; padding: 13px 22px; }
  .check { display: flex; gap: 8px; align-items: center; font-weight: 700; margin: 8px 0; }
  .check input { width: 20px; height: 20px; accent-color: var(--ink); }
  .box { display: grid; gap: 10px; padding: 14px; border: 2.5px solid var(--ink); margin-bottom: 14px; }
  .box .btn { width: auto; justify-self: start; padding: 11px 18px; }
  .chips { display: flex; gap: 8px; }
  .chip { border: 2.5px solid var(--ink); border-radius: 4px; padding: 6px 12px; font-weight: 800; cursor: pointer; }
  .chip.on { background: var(--ink); color: #fff; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .q { display: flex; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; justify-self: start; }
  .notice { margin-top: 12px; }
  .row-btns { display: flex; gap: 10px; }
  .row-btns .btn { width: auto; padding: 11px 18px; }
</style>
