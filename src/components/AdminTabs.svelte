<script lang="ts">
  import { auth } from '../lib/session.svelte';
  let { active }: { active: 'settings' | 'duties' | 'schedule' | 'faq' | 'roles' } = $props();
  const tabs = [
    { id: 'settings', href: '#/admin/einstellungen', label: 'Einstellungen' },
    { id: 'duties', href: '#/admin/dienste', label: 'Dienste' },
    { id: 'schedule', href: '#/admin/ablauf', label: 'Ablaufplan' },
    { id: 'faq', href: '#/admin/faq', label: 'FAQ & Haus' },
    { id: 'roles', href: '#/admin/rollen', label: 'Rollen' },
  ] as const;
  // Orga-Helfer: nur Dienste, Ablaufplan, FAQ & Haus
  const shown = $derived(auth.profile?.role === 'admin' ? tabs : tabs.filter((t) => t.id !== 'settings' && t.id !== 'roles'));
</script>

<div class="tabs">
  {#each shown as t}<a class:on={active === t.id} href={t.href}>{t.label}</a>{/each}
</div>

<style>
  .tabs { display: flex; margin: -6px 0 22px; border-bottom: 2.5px solid var(--ink); overflow-x: auto; }
  a { padding: 8px 14px; font-weight: 800; font-size: 13px; text-transform: uppercase; text-decoration: none; white-space: nowrap; }
  .on { background: var(--ink); color: #fff; }
</style>
