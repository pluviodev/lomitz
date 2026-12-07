<script lang="ts">
  import type { Question } from '../lib/core/form.ts';
  let { q, value = $bindable(), error }: { q: Question; value: string | boolean | undefined; error?: string } = $props();
</script>

<div class="field">
  {#if q.type === 'bool'}
    <label class="check">
      <input type="checkbox" checked={value === true} onchange={(e) => (value = e.currentTarget.checked)} />
      <span>{q.label}</span>
    </label>
  {:else if q.type === 'choice'}
    <span class="label">{q.label}{q.required ? ' *' : ''}</span>
    <div class="chips" role="radiogroup" aria-label={q.label}>
      {#each q.options ?? [] as opt}
        <label class="chip" class:on={value === opt}>
          <input type="radio" name={q.key} value={opt} checked={value === opt} onchange={() => (value = opt)} />{opt}
        </label>
      {/each}
    </div>
  {:else}
    <label class="label" for={q.key}>{q.label}{q.required ? ' *' : ''}</label>
    <textarea id={q.key} class="input" rows="3" value={typeof value === 'string' ? value : ''}
      oninput={(e) => (value = e.currentTarget.value)}></textarea>
  {/if}
  {#if error}<p class="err">{error}</p>{/if}
</div>

<style>
  .field { margin-top: 18px; }
  .check { display: flex; gap: 10px; align-items: flex-start; font-weight: 600; cursor: pointer; }
  .check input { width: 22px; height: 22px; accent-color: var(--ink); margin: 0; flex: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { border: 2.5px solid var(--ink); border-radius: 4px; padding: 8px 14px; font-weight: 800; cursor: pointer; background: #fff; }
  .chip.on { background: var(--ink); color: #fff; }
  .chip input { position: absolute; opacity: 0; pointer-events: none; }
  .chip:focus-within { outline: 3px solid var(--ink); outline-offset: 2px; }
</style>
