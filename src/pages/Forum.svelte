<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, myRegistration, type Edition, type Registration } from '../lib/data';
  import { formatDateTime } from '../lib/core/dates.ts';

  type Topic = { id: string; title: string; body: string; done: boolean; author: string | null; replies: number; last_activity: string };

  let edition = $state<Edition | null>(null);
  let reg = $state<Registration | null>(null);
  let topics = $state<Topic[]>([]);
  let ready = $state(false);
  let title = $state('');
  let body = $state('');
  let saving = $state(false);
  let failed = $state<string | null>(null);

  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');
  const dabei = $derived(reg?.status === 'confirmed');

  onMount(async () => {
    edition = await activeEdition();
    reg = await myRegistration(edition.id);
    await load();
    ready = true;
  });

  async function load() {
    const { data } = await supabase.from('forum_topic_list').select('id, title, body, done, author, replies, last_activity')
      .eq('edition_id', edition!.id).order('last_activity', { ascending: false });
    topics = (data ?? []) as Topic[];
  }

  async function ask(e: SubmitEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    saving = true;
    failed = null;
    const { error } = await supabase.from('forum_topics')
      .insert({ edition_id: edition!.id, author_reg: reg!.id, title: title.trim().slice(0, 140), body: body.trim().slice(0, 4000) });
    saving = false;
    if (error) { failed = 'Das hat nicht geklappt.'; return; }
    title = '';
    body = '';
    await load();
  }
</script>

<Nav active="forum" />
<main class="page">
  <h1 class="h-display">Forum</h1>
  {#if !ready}
    <p>Lädt …</p>
  {:else if !dabei && !isOrga}
    <p class="notice">Das Forum siehst du, sobald du dabei bist.</p>
  {:else}
    {#if dabei}
      <form class="new" onsubmit={ask}>
        <label class="label" for="t">Neue Frage</label>
        <input id="t" class="input" maxlength="140" placeholder="z. B. Kann jemand einen Beamer mitbringen?" bind:value={title} />
        <textarea class="input" rows="3" maxlength="4000" placeholder="Details (optional)" bind:value={body}></textarea>
        {#if failed}<p class="err">{failed}</p>{/if}
        <button class="btn" type="submit" disabled={saving || !title.trim()}>Frage stellen</button>
      </form>
    {/if}

    <h2>Fragen ({topics.length})</h2>
    {#each topics as t (t.id)}
      <a class="topic" class:done={t.done} href={`#/forum/${t.id}`}>
        <b>{t.title}</b>
        <span class="meta">
          {t.author ?? 'gelöscht'} · {t.replies} {t.replies === 1 ? 'Antwort' : 'Antworten'} · {formatDateTime(t.last_activity)}
          {#if t.done}<span class="tag lime">erledigt</span>{/if}
        </span>
      </a>
    {:else}
      <p>Noch keine Fragen.</p>
    {/each}
  {/if}
</main>

<style>
  .new { display: grid; gap: 10px; max-width: 640px; margin-bottom: 8px; }
  .topic { display: grid; gap: 4px; border-top: 2px solid var(--ink); padding: 12px 0; text-decoration: none; color: inherit; }
  .topic b { font-size: 17px; font-weight: 800; }
  .topic.done b { opacity: .6; }
  .meta { font-size: 13px; opacity: .75; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
</style>
