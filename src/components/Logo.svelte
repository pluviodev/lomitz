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
    <path fill="currentColor" d="M32 0a14 14 0 1 1 0 28a14 14 0 1 1 0-28zM18 27h28a4 4 0 0 1 0 8H43c0 5 4 8 6 13l8 38h3a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4h3l8-38c2-5 6-8 6-13h-3a4 4 0 0 1 0-8z" />
  </svg><span aria-hidden="true">TZ</span>
</span>

<style>
  .logo { display: inline-flex; align-items: baseline; font-weight: 900; text-transform: uppercase; letter-spacing: -.02em; line-height: 1; white-space: nowrap; }
  svg { height: .7em; width: auto; margin: 0 .03em; }
</style>
