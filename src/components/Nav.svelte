<script lang="ts">
  import { auth, signOut } from '../lib/session.svelte';
  import Logo from './Logo.svelte';
  let { active }: { active: string } = $props();

  const role = $derived(auth.profile?.role ?? 'participant');
  const items = $derived([
    { id: 'home', href: '#/', label: 'Mein Lomitz' },
    { id: 'games', href: '#/spiele', label: 'Spiele' },
    { id: 'collection', href: '#/sammlung', label: 'Sammlung' },
    { id: 'info', href: '#/info', label: 'Info' },
    { id: 'news', href: '#/neuigkeiten', label: 'Neuigkeiten' },
    { id: 'details', href: '#/angaben', label: 'Meine Angaben' },
    ...(role !== 'participant' ? [{ id: 'orga-list', href: '#/orga/teilnehmer', label: 'Teilnehmerliste' }] : []),
    ...(role === 'admin'
      ? [
          { id: 'admin-admission', href: '#/admin/zusagen', label: 'Zusagen' },
          { id: 'admin-invites', href: '#/admin/einladungen', label: 'Einladungen' },
          { id: 'admin-broadcast', href: '#/admin/rundmail', label: 'Rundmail' },
          { id: 'admin-settings', href: '#/admin/einstellungen', label: 'Einstellungen' },
        ]
      : []),
  ]);
  const name = $derived(auth.profile?.name ?? '');
</script>

<nav>
  <a class="brand" href="#/"><Logo /><small>Spielewochenende</small></a>
  <div class="items">
    {#each items as it}
      <a class:on={active === it.id} href={it.href}>{it.label}</a>
    {/each}
  </div>
  <span class="me">
    <i aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</i>
    <span class="nm">{name}</span>
    <button onclick={signOut}>Abmelden</button>
  </span>
</nav>

<style>
  nav { background: var(--ink); color: #fff; display: flex; align-items: center; gap: 12px 18px; padding: 12px; font-weight: 800; font-size: 13px; letter-spacing: .02em; text-transform: uppercase; flex-wrap: wrap; }
  a { text-decoration: none; }
  .brand { font-size: 19px; color: var(--lime); --logo-pip: var(--ink); line-height: .9; margin-right: 6px; }
  .brand small { display: block; color: #fff; font-size: 11px; font-weight: 600; opacity: .75; letter-spacing: .04em; text-transform: uppercase; }
  .items { display: flex; gap: 14px; overflow-x: auto; order: 3; width: 100%; padding-bottom: 2px; scrollbar-width: none; }
  .items::-webkit-scrollbar { display: none; }
  .items a { white-space: nowrap; }
  .on { box-shadow: inset 0 -3px 0 var(--lime); padding-bottom: 4px; }
  .me { margin-left: auto; display: flex; align-items: center; gap: 8px; text-transform: none; font-weight: 600; }
  .me i { width: 30px; height: 30px; border-radius: 50%; background: var(--lime); color: var(--ink); display: grid; place-items: center; font-style: normal; font-weight: 900; }
  .me button { background: none; border: 0; color: #fff; opacity: .75; cursor: pointer; font-size: 12px; text-decoration: underline; }
  .nm { display: none; }
  @media (min-width: 860px) {
    nav { padding: 14px 30px; gap: 24px; flex-wrap: nowrap; }
    .brand { font-size: 22px; }
    .items { order: 0; width: auto; gap: 24px; }
    .nm { display: inline; }
  }
</style>
