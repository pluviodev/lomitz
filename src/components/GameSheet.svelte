<script lang="ts">
  import AddGame from '../pages/AddGame.svelte';

  // „Spiel mitbringen“ als Fenster über der aktuellen Seite – kein Seitenwechsel
  let { onclose, ondone }: { onclose: () => void; ondone: () => void } = $props();
</script>

<div class="overlay" role="dialog" aria-modal="true" aria-label="Spiel mitbringen">
  <div class="sheet">
    <button type="button" class="close" onclick={onclose}>Schließen ✕</button>
    <AddGame link={null} embedded {ondone} />
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 50; background: rgba(23, 53, 42, .55); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow-y: auto; }
  .sheet { background: #fff; width: 100%; max-width: 600px; padding: 18px 16px 24px; border-radius: 6px; margin-top: 4vh; }
  .close { display: block; margin: 0 0 8px auto; background: none; border: 0; font: inherit; font-weight: 800; font-size: 14px; padding: 8px 4px; cursor: pointer; }
</style>
