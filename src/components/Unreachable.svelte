<script lang="ts"></script>

<section class="wrap">
  <h1 class="h-display">Gerade nicht erreichbar</h1>
  <p>Das Portal kommt gerade nicht an seine Daten. Versuch es in ein paar Minuten noch mal – oder sag der Orga Bescheid.</p>
  <button class="btn" onclick={() => location.reload()}>Neu laden</button>
</section>

<style>
  .wrap { min-height: 100vh; background: var(--lime); padding: 40px 24px; display: flex; flex-direction: column; gap: 18px; justify-content: center; max-width: 560px; margin: 0 auto; }
  h1 { font-size: 48px; }
  .btn { width: auto; align-self: flex-start; padding: 14px 22px; }
</style>
