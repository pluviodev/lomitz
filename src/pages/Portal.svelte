<script lang="ts">
  import { onMount } from 'svelte';
  import portalImg from '../../assets/fotos/portal-lomizil.jpg';
  import { supabase } from '../lib/supabase';
  import { formatDateRange } from '../lib/core/dates';
  import { NEUTRAL_LOGIN_MSG, loginErrorKind } from '../lib/auth';
  import { auth } from '../lib/session.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import Logo from '../components/Logo.svelte';

  type Info = { title: string; starts_on: string; ends_on: string; location: string };
  let info = $state<Info | null>(null);
  let unreachable = $state(false);
  let email = $state('');
  let sending = $state(false);
  let message = $state<string | null>(null);
  let withPassword = $state(false);
  let password = $state('');
  let pwError = $state<string | null>(null);

  onMount(async () => {
    const { data, error } = await supabase.from('portal_info').select('*').maybeSingle();
    if (error) unreachable = true;
    else info = data;
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (withPassword) await loginWithPassword();
    else await sendLink();
  }

  async function loginWithPassword() {
    sending = true;
    pwError = null;
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    sending = false;
    if (!error) return; // Sitzung wechselt → App zeigt „Mein Lomitz“
    if (loginErrorKind(error) === 'unreachable') unreachable = true;
    else pwError = 'Mail oder Passwort stimmt nicht. Noch kein Passwort? Dann lass dir einen Login-Link schicken.';
  }

  async function sendLink() {
    sending = true;
    message = null;
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
    });
    sending = false;
    if (loginErrorKind(error) === 'unreachable') unreachable = true;
    else message = NEUTRAL_LOGIN_MSG;
  }
</script>

{#if unreachable}
  <Unreachable />
{:else}
  <main class="portal" style={`background-image:url(${portalImg})`}>
    <div class="box">
      <h1 class="h-display" aria-label={info?.title ?? 'Lomitz'}><Logo />{#if info}<br />{info.starts_on.slice(0, 4)}{/if}</h1>
      {#if info}
        <p class="sub">Spielewochenende<br />{formatDateRange(info.starts_on, info.ends_on)} · {info.location}</p>
      {/if}
      <form onsubmit={submit}>
        {#if auth.linkError}<p class="warn" role="alert">{auth.linkError}</p>{/if}
        <label class="label" for="email">Deine E-Mail</label>
        <input id="email" class="input" type="email" required autocomplete="email"
               placeholder="name@beispiel.de" bind:value={email} />
        {#if withPassword}
          <label class="label pw" for="password">Passwort</label>
          <input id="password" class="input" type="password" required autocomplete="current-password" bind:value={password} />
          <button class="btn" type="submit" disabled={sending}>{sending ? 'Einen Moment …' : 'Einloggen'}</button>
          {#if pwError}<p class="ok" role="alert">{pwError}</p>{/if}
        {:else}
          <button class="btn" type="submit" disabled={sending}>
            {sending ? 'Wird geschickt …' : 'Login-Link schicken'}
          </button>
          {#if message}<p class="ok" role="status">{message}</p>{/if}
        {/if}
        <button type="button" class="switch" onclick={() => { withPassword = !withPassword; message = null; pwError = null; }}>
          {withPassword ? 'Stattdessen Login-Link per Mail' : 'Mit Passwort einloggen'}
        </button>
        <p class="hint">Noch kein Account? Die Anmeldung läuft nur über einen Einladungslink von der Orga.</p>
      </form>
    </div>
  </main>
{/if}

<style>
  .portal { min-height: 100vh; background-size: cover; background-position: center 60%; padding: 16px; display: flex; align-items: flex-start; }
  .box { background: var(--lime); padding: 28px 24px; width: 100%; max-width: 440px; display: flex; flex-direction: column; }
  h1 { font-size: clamp(56px, 16vw, 84px); }
  .sub { font-weight: 800; font-size: 20px; line-height: 1.15; margin: 18px 0 0; }
  form { padding-top: 26px; display: flex; flex-direction: column; }
  .btn { margin-top: 10px; }
  .pw { margin-top: 14px; }
  .switch { background: none; border: 0; padding: 0; margin-top: 12px; align-self: flex-start; font-weight: 800; font-size: 13px; text-decoration: underline; cursor: pointer; }
  .hint { font-size: 13px; margin: 12px 0 0; opacity: .8; }
  .ok { font-size: 14px; font-weight: 600; margin: 12px 0 0; border-left: 4px solid var(--ink); padding-left: 10px; }
  .warn { font-size: 14px; font-weight: 600; margin: 0 0 14px; background: var(--ink); color: #fff; padding: 10px 12px; border-radius: 4px; }
  @media (min-width: 700px) {
    .portal { padding: 44px; }
    .box { padding: 34px; }
  }
</style>
