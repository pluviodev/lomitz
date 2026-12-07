<script lang="ts">
  // Wortmarke LOMITZ: O = Würfel (Fünf), I = Mensch-ärgere-dich-nicht-Figur.
  // Größe über font-size, Farbe über color; Augen nehmen --logo-pip (Standard: Hintergrund-Lime).
  let { class: cls = '' }: { class?: string } = $props();
</script>

<span class={`logo ${cls}`} role="img" aria-label="Lomitz">
  <span aria-hidden="true">L</span><svg viewBox="0 0 100 100" aria-hidden="true">
    <rect width="100" height="100" rx="18" fill="currentColor" />
    <g fill="var(--logo-pip, var(--lime))">
      <circle cx="27" cy="27" r="10" /><circle cx="73" cy="27" r="10" /><circle cx="50" cy="50" r="10" />
      <circle cx="27" cy="73" r="10" /><circle cx="73" cy="73" r="10" />
    </g>
  </svg><span aria-hidden="true">M</span><svg viewBox="0 0 64 100" aria-hidden="true">
    <g fill="currentColor"><circle cx="32" cy="17" r="17" /><path d="M25 28H39L58 89Q60 100 49 100H15Q4 100 6 89Z" /></g>
  </svg><span aria-hidden="true">TZ</span>
</span>

<style>
  .logo { display: inline-flex; align-items: baseline; font-weight: 900; text-transform: uppercase; letter-spacing: -.02em; line-height: 1; white-space: nowrap; }
  svg { height: .7em; width: auto; margin: 0 .03em; }
</style>
