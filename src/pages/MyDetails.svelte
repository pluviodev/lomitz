<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import QuestionField from '../components/QuestionField.svelte';
  import { auth, refreshProfile, signOut } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, callFunction, myRegistration, type Registration } from '../lib/data';
  import { buildQuestions, validateAnswers, type Question } from '../lib/core/form.ts';
  import { passwordProblem } from '../lib/auth';

  let name = $state(auth.profile?.name ?? '');
  let reg = $state<Registration | null>(null);
  let questions = $state<Question[]>([]);
  let answers = $state<Record<string, string | boolean | undefined>>({});
  let errors = $state<Record<string, string>>({});
  let saved = $state(false);
  let saving = $state(false);
  let confirmDelete = $state(false);
  let deleting = $state(false);
  let failed = $state<string | null>(null);
  let pw = $state('');
  let pw2 = $state('');
  let pwMsg = $state<{ ok: boolean; text: string } | null>(null);
  let pwSaving = $state(false);

  onMount(async () => {
    const ed = await activeEdition();
    reg = await myRegistration(ed.id);
    questions = buildQuestions(ed.form_config, ed).filter((q) => q.key !== 'reduced');
    if (reg) answers = { ...reg.answers };
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    saved = false;
    failed = null;
    const n = name.trim().slice(0, 80);
    errors = n ? {} : { name: 'Bitte gib deinen Namen an' };
    let clean: Record<string, string | boolean> = {};
    if (reg) {
      const v = validateAnswers(questions, answers);
      errors = { ...errors, ...v.errors };
      clean = { ...v.answers, ...(reg.answers.reduced !== undefined ? { reduced: reg.answers.reduced } : {}) };
    }
    if (Object.keys(errors).length) return;
    saving = true;
    const p = await supabase.from('profiles').update({ name: n }).eq('id', auth.profile!.id);
    const r = reg ? await supabase.from('registrations').update({ answers: clean }).eq('id', reg.id) : { error: null };
    saving = false;
    if (p.error || r.error) { failed = 'Speichern hat nicht geklappt. Versuch es noch mal.'; return; }
    await refreshProfile();
    saved = true;
  }

  const PW_ERRORS: Record<string, string> = {
    same_password: 'Das ist schon dein Passwort.',
    weak_password: 'Zu schwach – nimm ein längeres Passwort.',
    reauthentication_needed: 'Bitte logg dich einmal neu per Login-Link ein und versuch es dann noch mal.',
  };

  async function savePassword(e: SubmitEvent) {
    e.preventDefault();
    const problem = passwordProblem(pw, pw2);
    if (problem) { pwMsg = { ok: false, text: problem }; return; }
    pwSaving = true;
    const { error } = await supabase.auth.updateUser({ password: pw });
    pwSaving = false;
    if (error) {
      pwMsg = { ok: false, text: PW_ERRORS[(error as { code?: string }).code ?? ''] ?? 'Speichern hat nicht geklappt.' };
      return;
    }
    pw = '';
    pw2 = '';
    pwMsg = { ok: true, text: 'Passwort gespeichert. Du kannst dich jetzt auch mit Mail + Passwort einloggen.' };
  }

  async function deleteAccount() {
    deleting = true;
    const r = await callFunction<{ ok?: boolean }>('delete-account', {}).catch(() => ({ ok: false }));
    deleting = false;
    if (r.ok) await signOut();
    else failed = 'Löschen hat nicht geklappt. Bitte melde dich bei der Orga.';
  }
</script>

<Nav active="details" />
<main class="page">
  <h1 class="h-display">Meine Angaben</h1>
  <form onsubmit={save} novalidate>
    <label class="label" for="name">Name</label>
    <input id="name" class="input" bind:value={name} autocomplete="name" />
    {#if errors.name}<p class="err">{errors.name}</p>{/if}
    <p class="mail">Mail: {auth.profile?.email}</p>

    {#if reg}
      {#each questions as q (q.key)}
        <QuestionField {q} bind:value={answers[q.key]} error={errors[q.key]} />
      {/each}
      {#if reg.answers.reduced !== undefined}
        <p class="notice">Ermäßigung: {reg.answers.reduced ? 'ja' : 'nein'} – ändern kann das nur die Orga.</p>
      {/if}
    {/if}

    <button class="btn save" type="submit" disabled={saving}>{saving ? 'Speichert …' : 'Speichern'}</button>
    {#if saved}<p class="notice" role="status">Gespeichert.</p>{/if}
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  </form>

  <h2>Passwort</h2>
  <p class="expl">Optional. Damit kannst du dich auch ohne Login-Link einloggen. Passwort vergessen? Einfach per Login-Link einloggen und hier ein neues festlegen.</p>
  <form onsubmit={savePassword} novalidate>
    <label class="label" for="pw">Neues Passwort</label>
    <input id="pw" class="input" type="password" autocomplete="new-password" bind:value={pw} />
    <label class="label pw2" for="pw2">Wiederholen</label>
    <input id="pw2" class="input" type="password" autocomplete="new-password" bind:value={pw2} />
    <button class="btn save" type="submit" disabled={pwSaving}>{pwSaving ? 'Speichert …' : 'Passwort speichern'}</button>
    {#if pwMsg}<p class={pwMsg.ok ? 'notice' : 'err'} role="status">{pwMsg.text}</p>{/if}
  </form>

  <h2>Account löschen</h2>
  {#if !confirmDelete}
    <button class="btn btn-o del" onclick={() => (confirmDelete = true)}>Account löschen</button>
  {:else}
    <p><b>Endgültig löschen?</b> Deine Anmeldung, deine Angaben und deine Spiele sind danach weg. Willst du nur nicht kommen, sag lieber auf „Mein Lomitz“ ab.</p>
    <div class="two">
      <button class="btn" onclick={deleteAccount} disabled={deleting}>Ja, alles löschen</button>
      <button class="btn btn-o" onclick={() => (confirmDelete = false)}>Doch nicht</button>
    </div>
  {/if}
</main>

<style>
  form { max-width: 560px; }
  .expl { font-size: 14px; max-width: 560px; margin: 0 0 12px; }
  .pw2 { margin-top: 14px; }
  .mail { font-size: 14px; opacity: .7; margin: 8px 0 0; }
  .save { margin-top: 26px; }
  .notice { margin-top: 14px; }
  .del { width: auto; padding: 10px 18px; }
  .two { display: grid; gap: 10px; max-width: 560px; }
</style>
