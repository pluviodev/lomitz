<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { supabase } from '../lib/supabase';
  import { activeEdition, loadSections, type Edition } from '../lib/data';
  import { groupSections, KIND_LABEL, type InfoSection, type SectionKind } from '../lib/core/sections.ts';

  let edition = $state<Edition | null>(null);
  let sections = $state<InfoSection[]>([]);
  let editing = $state<string | null>(null);
  let kind = $state<SectionKind>('faq');
  let title = $state('');
  let body = $state('');
  let msg = $state<string | null>(null);
  let confirmDel = $state<string | null>(null);

  const KINDS: SectionKind[] = ['faq', 'house', 'checklist'];
  const HEAD: Record<SectionKind, string> = { faq: 'FAQ-Fragen', house: 'Haus-Infos', checklist: 'Checklisten' };
  const HELP: Record<SectionKind, string> = {
    faq: 'Titel = die Frage, Text = die Antwort.',
    house: 'z. B. Spielregeln, Anreise, Essen. Erscheint zum Aufklappen.',
    checklist: 'Jede Zeile mit „- “ am Anfang wird ein Punkt zum Abhaken. Andere Zeilen erscheinen als Text darunter.',
  };

  onMount(async () => {
    edition = await activeEdition();
    await load();
  });
  async function load() { sections = await loadSections(edition!.id); }

  const g = $derived(groupSections(sections));

  function startEdit(s: InfoSection) {
    editing = s.id; kind = s.kind; title = s.title; body = s.body_md; msg = null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function clear() { editing = null; title = ''; body = ''; }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    msg = null;
    if (!title.trim()) { msg = 'Bitte einen Titel eintragen.'; return; }
    const row = { kind, title: title.trim(), body_md: body.trim() };
    const { error } = editing
      ? await supabase.from('info_sections').update(row).eq('id', editing)
      : await supabase.from('info_sections').insert({
          ...row, edition_id: edition!.id, sort: Math.max(-1, ...g[kind].map((s) => s.sort)) + 1,
        });
    if (error) { msg = 'Speichern hat nicht geklappt.'; return; }
    msg = editing ? 'Geändert.' : 'Hinzugefügt.';
    clear();
    await load();
  }

  async function move(list: InfoSection[], idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const order = [...list];
    [order[idx], order[j]] = [order[j], order[idx]];
    await Promise.all(order.map((s, n) => supabase.from('info_sections').update({ sort: n }).eq('id', s.id)));
    await load();
  }

  async function remove(id: string) {
    await supabase.from('info_sections').delete().eq('id', id);
    confirmDel = null;
    if (editing === id) clear();
    await load();
  }
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">FAQ & Haus</h1>
  <AdminTabs active="faq" />

  <form class="box" onsubmit={save} novalidate>
    <span class="label">{editing ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}</span>
    <div class="chips" role="radiogroup" aria-label="Art">
      {#each KINDS as k}
        <label class="chip" class:on={kind === k}><input type="radio" name="kind" value={k} bind:group={kind} />{KIND_LABEL[k]}</label>
      {/each}
    </div>
    <p class="hint">{HELP[kind]}</p>
    <input class="input" bind:value={title} placeholder={kind === 'faq' ? 'Frage, z. B. Brauche ich Bettwäsche?' : 'Titel'} aria-label="Titel" />
    <textarea class="input" rows="8" bind:value={body} placeholder={kind === 'checklist' ? '- Betten machen\n- Licht ausschalten' : 'Text (Markdown)'} aria-label="Text"></textarea>
    <div class="btns">
      <button class="btn" type="submit">{editing ? 'Änderung speichern' : 'Hinzufügen'}</button>
      {#if editing}<button class="btn btn-o" type="button" onclick={clear}>Abbrechen</button>{/if}
    </div>
    {#if msg}<p class="notice" role="status">{msg}</p>{/if}
  </form>

  {#each KINDS as k}
    <h2>{HEAD[k]}</h2>
    {#each g[k] as s, idx (s.id)}
      <div class="item">
        <b>{s.title}</b>
        <span class="acts">
          <button class="lnk" aria-label="nach oben" disabled={idx === 0} onclick={() => move(g[k], idx, -1)}>↑</button>
          <button class="lnk" aria-label="nach unten" disabled={idx === g[k].length - 1} onclick={() => move(g[k], idx, 1)}>↓</button>
          <button class="lnk" onclick={() => startEdit(s)}>bearbeiten</button>
          {#if confirmDel === s.id}
            <button class="lnk" onclick={() => remove(s.id)}>wirklich löschen</button>
          {:else}
            <button class="lnk" onclick={() => (confirmDel = s.id)}>löschen</button>
          {/if}
        </span>
      </div>
    {:else}
      <p class="muted">Noch nichts.</p>
    {/each}
  {/each}
</main>

<style>
  .box { display: grid; gap: 10px; padding: 14px; border: 2.5px solid var(--ink); max-width: 680px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { border: 2.5px solid var(--ink); border-radius: 4px; padding: 8px 12px; font-weight: 800; cursor: pointer; font-size: 14px; }
  .chip.on { background: var(--ink); color: #fff; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .hint { font-size: 13px; opacity: .75; margin: 0; }
  .btns { display: flex; gap: 10px; flex-wrap: wrap; }
  .btns .btn { width: auto; padding: 11px 18px; }
  .item { display: flex; justify-content: space-between; align-items: center; gap: 8px 12px; flex-wrap: wrap; padding: 8px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .acts { display: flex; gap: 12px; flex-wrap: wrap; }
  .lnk { background: none; border: 0; font-weight: 700; text-decoration: underline; cursor: pointer; font-size: 14px; }
  .lnk:disabled { opacity: .3; cursor: default; }
  .muted { opacity: .7; }
</style>
