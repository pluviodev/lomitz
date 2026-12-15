<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import { auth } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, myRegistration, type Registration } from '../lib/data';
  import { formatDateTime } from '../lib/core/dates.ts';

  let { id }: { id: string } = $props();

  type Topic = { id: string; title: string; body: string; done: boolean; author: string | null; created_at: string; mine: boolean };
  type Post = { id: string; body: string; author: string | null; created_at: string; mine: boolean };

  let reg = $state<Registration | null>(null);
  let topic = $state<Topic | null>(null);
  let posts = $state<Post[]>([]);
  let ready = $state(false);
  let answer = $state('');
  let saving = $state(false);
  let failed = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);

  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');
  const dabei = $derived(reg?.status === 'confirmed');

  onMount(async () => {
    const ed = await activeEdition();
    reg = await myRegistration(ed.id);
    await load();
    ready = true;
  });

  async function load() {
    const { data: t } = await supabase.from('forum_topic_list').select('id, title, body, done, author, created_at, mine').eq('id', id).maybeSingle();
    topic = t as Topic | null;
    const { data } = await supabase.from('forum_post_list').select('id, body, author, created_at, mine').eq('topic_id', id).order('created_at');
    posts = (data ?? []) as Post[];
  }

  async function reply(e: SubmitEvent) {
    e.preventDefault();
    if (!answer.trim()) return;
    saving = true;
    failed = null;
    const { error } = await supabase.from('forum_posts').insert({ topic_id: id, author_reg: reg!.id, body: answer.trim().slice(0, 4000) });
    saving = false;
    if (error) { failed = 'Das hat nicht geklappt.'; return; }
    answer = '';
    await load();
  }

  async function toggleDone() {
    await supabase.from('forum_topics').update({ done: !topic!.done }).eq('id', id);
    await load();
  }

  async function removePost(p: Post) {
    await supabase.from('forum_posts').delete().eq('id', p.id);
    confirmDel = null;
    await load();
  }

  async function removeTopic() {
    await supabase.from('forum_topics').delete().eq('id', id);
    location.hash = '#/forum';
  }
</script>

<Nav active="forum" />
<main class="page">
  <a class="back" href="#/forum">← Alle Fragen</a>
  {#if !ready}
    <p>Lädt …</p>
  {:else if !topic}
    <p class="notice">Diese Frage gibt es nicht (mehr).</p>
  {:else}
    <h1 class="title">{topic.title}</h1>
    <p class="meta">{topic.author ?? 'gelöscht'} · {formatDateTime(topic.created_at)} {#if topic.done}<span class="tag lime">erledigt</span>{/if}</p>
    {#if topic.body}<p class="text">{topic.body}</p>{/if}
    {#if topic.mine || isOrga}
      <div class="acts">
        <button class="lnk" onclick={toggleDone}>{topic.done ? 'wieder offen' : 'als erledigt markieren'}</button>
        <button class="lnk" onclick={() => (confirmDel = 'topic')}>Frage löschen</button>
      </div>
      {#if confirmDel === 'topic'}
        <div class="really">
          <span>Frage samt Antworten löschen?</span>
          <button class="lnk" onclick={removeTopic}>Ja, löschen</button>
          <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
        </div>
      {/if}
    {/if}

    <h2>Antworten ({posts.length})</h2>
    {#each posts as p (p.id)}
      <div class="post">
        <p class="meta">{p.author ?? 'gelöscht'} · {formatDateTime(p.created_at)}
          {#if p.mine || isOrga}<button class="lnk" onclick={() => (confirmDel = p.id)}>löschen</button>{/if}</p>
        <p class="text">{p.body}</p>
        {#if confirmDel === p.id}
          <div class="really">
            <span>Antwort löschen?</span>
            <button class="lnk" onclick={() => removePost(p)}>Ja, löschen</button>
            <button class="lnk" onclick={() => (confirmDel = null)}>Abbrechen</button>
          </div>
        {/if}
      </div>
    {:else}
      <p class="muted">Noch keine Antworten.</p>
    {/each}

    {#if dabei}
      <form class="reply" onsubmit={reply}>
        <label class="label" for="a">Deine Antwort</label>
        <textarea id="a" class="input" rows="3" maxlength="4000" bind:value={answer}></textarea>
        {#if failed}<p class="err">{failed}</p>{/if}
        <button class="btn" type="submit" disabled={saving || !answer.trim()}>Antworten</button>
      </form>
    {/if}
  {/if}
</main>

<style>
  .back { display: inline-block; font-weight: 800; font-size: 14px; margin-bottom: 12px; padding: 6px 0; }
  .title { font-size: clamp(24px, 6vw, 34px); font-weight: 900; margin: 0 0 4px; }
  .meta { font-size: 13px; opacity: .75; margin: 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .text { white-space: pre-wrap; max-width: 680px; margin: 8px 0 0; }
  .acts { display: flex; gap: 16px; margin-top: 10px; flex-wrap: wrap; }
  .post { border-top: 2px solid var(--ink); padding: 10px 0; }
  .reply { display: grid; gap: 10px; max-width: 640px; margin-top: 18px; }
  .muted { opacity: .7; }
  .lnk { background: none; border: 0; padding: 6px 0; font: inherit; font-weight: 700; font-size: 13px; text-decoration: underline; cursor: pointer; }
  .really { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin-top: 8px; padding: 8px 10px; background: rgba(207, 232, 74, .35); font-size: 14px; font-weight: 600; }
</style>
