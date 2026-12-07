<script lang="ts">
  import { onMount } from 'svelte';
  import portalImg from '../../assets/fotos/portal-lomizil.jpg';
  import Logo from '../components/Logo.svelte';
  import QuestionField from '../components/QuestionField.svelte';
  import Unreachable from '../components/Unreachable.svelte';
  import { callFunction } from '../lib/data';
  import { formatDateRange } from '../lib/core/dates.ts';
  import { formatEuro } from '../lib/core/money.ts';
  import type { Question } from '../lib/core/form.ts';

  let { code }: { code: string } = $props();

  type Info = { title: string; starts_on: string; ends_on: string; location: string; price_regular: number; price_reduced: number | null; reduced_label: string };
  type Phase = 'loading' | 'form' | 'invalid' | 'done' | 'already' | 'unreachable';

  let phase = $state<Phase>('loading');
  let info = $state<Info | null>(null);
  let questions = $state<Question[]>([]);
  let name = $state('');
  let email = $state('');
  let answers = $state<Record<string, string | boolean | undefined>>({});
  let errors = $state<Record<string, string>>({});
  let sending = $state(false);
  let confirmed = $state(false);

  onMount(async () => {
    try {
      const r = await callFunction<{ status: string; edition?: Info; questions?: Question[] }>('register', { action: 'info', code });
      if (r.status !== 'ok') { phase = 'invalid'; return; }
      info = r.edition!;
      questions = r.questions!;
      phase = 'form';
    } catch {
      phase = 'unreachable';
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    sending = true;
    errors = {};
    try {
      const r = await callFunction<{ status: string; confirmed?: boolean; errors?: Record<string, string> }>('register', {
        action: 'submit', code, name, email, answers,
      });
      if (r.status === 'errors') errors = r.errors ?? {};
      else if (r.status === 'ok') { confirmed = !!r.confirmed; phase = 'done'; }
      else if (r.status === 'already') phase = 'already';
      else phase = 'invalid';
    } catch {
      phase = 'unreachable';
    }
    sending = false;
  }
</script>

{#if phase === 'unreachable'}
  <Unreachable />
{:else}
  <main class="bg" style={`background-image:url(${portalImg})`}>
    <div class="box">
      <h1 class="h-display"><Logo />{#if info}<br />{info.starts_on.slice(0, 4)}{/if}</h1>

      {#if phase === 'loading'}
        <p class="sub">Einladung wird geprüft …</p>
      {:else if phase === 'invalid'}
        <p class="sub">Dieser Einladungslink gilt nicht (mehr).</p>
        <p>Melde dich bitte bei der Orga – sie schickt dir einen neuen.</p>
      {:else if phase === 'done'}
        {#if confirmed}
          <p class="sub">Du bist dabei!</p>
          <p>Wir haben dir eine Mail mit deinem Login-Link und den Überweisungsdaten geschickt.</p>
        {:else}
          <p class="sub">Fast geschafft!</p>
          <p>Deine Anmeldung ist da. Wir haben dir eine Mail mit deinem Login-Link geschickt. Die Orga meldet sich, ob du dabei bist oder auf der Warteliste stehst.</p>
        {/if}
      {:else if phase === 'already'}
        <p class="sub">Du bist schon angemeldet.</p>
        <p><a class="btn" href="#/">Login-Link anfordern</a></p>
      {:else if info}
        <p class="sub">Spielewochenende<br />{formatDateRange(info.starts_on, info.ends_on)} · {info.location}</p>
        <p class="price">
          Beitrag {formatEuro(Number(info.price_regular))}
          {#if info.price_reduced !== null} · ermäßigt {formatEuro(Number(info.price_reduced))}{/if}
        </p>
        <form onsubmit={submit} novalidate>
          <div class="field">
            <label class="label" for="name">Dein Name *</label>
            <input id="name" class="input" autocomplete="name" bind:value={name} />
            {#if errors.name}<p class="err">{errors.name}</p>{/if}
          </div>
          <div class="field">
            <label class="label" for="email">Deine E-Mail *</label>
            <input id="email" class="input" type="email" autocomplete="email" bind:value={email} />
            {#if errors.email}<p class="err">{errors.email}</p>{/if}
          </div>
          {#each questions as q (q.key)}
            <QuestionField {q} bind:value={answers[q.key]} error={errors[q.key]} />
          {/each}
          <button class="btn" type="submit" disabled={sending}>{sending ? 'Wird gesendet …' : 'Verbindlich anmelden'}</button>
        </form>
      {/if}
    </div>
  </main>
{/if}

<style>
  .bg { min-height: 100vh; background-size: cover; background-position: center 60%; padding: 16px; }
  .box { background: var(--lime); padding: 28px 24px; max-width: 560px; }
  h1 { font-size: clamp(52px, 15vw, 80px); }
  .sub { font-weight: 800; font-size: 20px; line-height: 1.15; margin: 18px 0 8px; }
  .price { font-weight: 600; margin: 0 0 6px; }
  .field { margin-top: 18px; }
  .btn { margin-top: 24px; }
  @media (min-width: 700px) { .bg { padding: 44px; } .box { padding: 34px; } }
</style>
