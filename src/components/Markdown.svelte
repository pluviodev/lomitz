<script lang="ts">
  import { renderMarkdown } from '../lib/core/markdown.ts';
  let { md }: { md: string } = $props();
</script>

<div class="md">{@html renderMarkdown(md)}</div>

<style>
  .md { max-width: 680px; font-size: 16px; }
  .md :global(h3) { font-weight: 900; text-transform: uppercase; font-size: 17px; margin: 22px 0 6px; }
  .md :global(p) { margin: 0 0 12px; }
  .md :global(ul) { margin: 0 0 12px; padding-left: 20px; }
  .md :global(a) { font-weight: 700; }
</style>
