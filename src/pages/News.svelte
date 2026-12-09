<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import Markdown from '../components/Markdown.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadNews, profileNames, type Edition, type News } from '../lib/data';
  import { formatDateTime } from '../lib/core/dates.ts';

  let edition = $state<Edition | null>(null);
  let news = $state<News[]>([]);
  let authors = $state<Record<string, string>>({});
  let title = $state('');
  let body = $state('');
  let saving = $state(false);
  let failed = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);
  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });

  async function load() {
    news = await loadNews(edition!.id);
    authors = await profileNames(news.map((n) => n.author_id).filter((x): x is string => !!x));
  }

  async function post(e: SubmitEvent) {
    e.preventDefault();
    failed = null;
    if (!title.trim()) { failed = 'Bitte einen Titel eintragen.'; return; }
    saving = true;
    const { error } = await supabase.from('news').insert({
      edition_id: edition!.id, title: title.trim(), body_md: body.trim(), author_id: auth.profile!.id,
    });
    saving = false;
    if (error) { failed = 'Speichern hat nicht geklappt.'; return; }
    title = '';
    body = '';
    await load();
  }

  async function remove(id: string) {
    await supabase.from('news').delete().eq('id', id);
    confirmDel = null;
    await load();
  }
</script>

<Nav active="news" />
<main class="page">
  <h1 class="h-display">Neuigkeiten</h1>

  {#if isOrga}
    <form class="new" onsubmit={post} novalidate>
      <label class="label" for="nt">Neue Neuigkeit</label>
      <input id="nt" class="input" placeholder="Titel" bind:value={title} />
      <textarea class="input" rows="5" placeholder="Text (Markdown: **fett**, - Liste, [Link](https://…))" aria-label="Text" bind:value={body}></textarea>
      <button class="btn" type="submit" disabled={saving}>{saving ? 'Speichert …' : 'Veröffentlichen'}</button>
      {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    </form>
  {/if}

  {#each news as n (n.id)}
    <article>
      <div class="meta">{formatDateTime(n.created_at)}{n.author_id && authors[n.author_id] ? ` · ${authors[n.author_id]}` : ''}</div>
      <h2>{n.title}</h2>
      {#if n.body_md}<Markdown md={n.body_md} />{/if}
      {#if isOrga}
        {#if confirmDel === n.id}
          <span class="really">Wirklich löschen?
            <button class="lnk" onclick={() => remove(n.id)}>Ja</button>
            <button class="lnk" onclick={() => (confirmDel = null)}>Nein</button></span>
        {:else}
          <button class="lnk" onclick={() => (confirmDel = n.id)}>löschen</button>
        {/if}
      {/if}
    </article>
  {:else}
    <p class="muted">Noch keine Neuigkeiten.</p>
  {/each}
</main>

<style>
  .new { display: grid; gap: 10px; max-width: 680px; margin-bottom: 28px; padding: 14px; border: 2.5px solid var(--ink); }
  .new .btn { width: auto; justify-self: start; padding: 11px 18px; }
  article { border-top: 2.5px solid var(--ink); padding: 14px 0; max-width: 680px; }
  article h2 { margin: 4px 0 8px; }
  .meta { font-size: 13px; opacity: .7; font-weight: 600; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 13px; }
  .really { font-size: 14px; font-weight: 600; }
  .muted { opacity: .7; }
</style>
