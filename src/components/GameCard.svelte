<script lang="ts">
  import { gameMeta, type GameGroup, type InterestKind } from '../lib/core/games.ts';
  type Sum = { names: string[]; mine: boolean };
  let { group, play, teach, onToggle }: { group: GameGroup; play: Sum; teach: Sum; onToggle: (k: InterestKind) => void } = $props();
  const g = $derived(group.first);
  const meta = $derived(gameMeta(g));
  const owners = $derived(group.copies.map((c) => c.owner_name));
</script>

<article class="card">
  <div class="img" style={g.thumb_url ? `background-image:url('${g.thumb_url}')` : ''}>{#if !g.thumb_url}<span>{group.title.trim().slice(0, 1).toUpperCase()}</span>{/if}</div>
  <div class="body">
    <h3>
      {#if g.bgg_id}<a href={`https://boardgamegeek.com/boardgame/${g.bgg_id}`} target="_blank" rel="noopener">{group.title}</a>{:else}{group.title}{/if}
      {#if g.year}<span class="year">{g.year}</span>{/if}
    </h3>
    {#if meta}<p class="meta">{meta}</p>{/if}
    <p class="own">
      {#if owners.length > 1}<span class="tag lime">{owners.length}× da</span> {owners.join(', ')}{:else}Bringt: {owners[0]}{/if}
    </p>
    <div class="acts">
      <button class="pill" class:on={play.mine} aria-pressed={play.mine} onclick={() => onToggle('play')}>Will ich spielen · {play.names.length}</button>
      <button class="pill" class:on={teach.mine} aria-pressed={teach.mine} onclick={() => onToggle('teach')}>Kann ich erklären · {teach.names.length}</button>
    </div>
    {#if play.names.length}<p class="who">Spielen wollen: {play.names.join(', ')}</p>{/if}
    {#if teach.names.length}<p class="who">Erklären können: {teach.names.join(', ')}</p>{/if}
  </div>
</article>

<style>
  .card { display: grid; grid-template-columns: 76px 1fr; gap: 14px; border-top: 4px solid var(--ink); padding: 14px 0; }
  .img { width: 76px; height: 76px; background: var(--lime) center/cover; display: grid; place-items: center; font-weight: 900; font-size: 28px; }
  h3 { margin: 0; font-weight: 900; font-size: 18px; text-transform: uppercase; line-height: 1.1; }
  h3 a { text-decoration: none; }
  h3 a:hover { text-decoration: underline; }
  .year { font-weight: 600; font-size: 13px; opacity: .6; margin-left: 6px; text-transform: none; }
  .meta, .own, .who { margin: 4px 0 0; font-size: 14px; }
  .who { opacity: .75; font-size: 13px; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .pill { border: 2.5px solid var(--ink); background: #fff; border-radius: 4px; padding: 6px 10px; font-weight: 800; font-size: 12px; text-transform: uppercase; cursor: pointer; }
  .pill.on { background: var(--ink); color: var(--lime); }
</style>
