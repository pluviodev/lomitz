<script lang="ts">
  import { onMount } from 'svelte';
  import { auth, signOut } from '../lib/session.svelte';
  import { myStatus, openIncomingRides } from '../lib/data';
  import Logo from './Logo.svelte';
  let { active }: { active: string } = $props();

  const role = $derived(auth.profile?.role ?? 'participant');
  // Forum und Mitfahren nur für „Dabei“ (und Orga); offene Mitfahr-Anfragen als Zahl
  let dabei = $state(false);
  let rideCount = $state(0);
  onMount(async () => {
    dabei = (await myStatus()) === 'confirmed';
    if (dabei) rideCount = await openIncomingRides().catch(() => 0);
  });
  const items = $derived([
    { id: 'home', href: '#/', label: 'Mein Lomitz' },
    { id: 'games', href: '#/spiele', label: 'Spiele' },
    ...(dabei || role !== 'participant' ? [
      { id: 'forum', href: '#/forum', label: 'Forum' },
      { id: 'rides', href: '#/mitfahren', label: rideCount ? `Mitfahren (${rideCount})` : 'Mitfahren' },
    ] : []),
    { id: 'info', href: '#/info', label: 'Info' },
    { id: 'faq', href: '#/faq', label: 'FAQ & Haus' },
    { id: 'news', href: '#/neuigkeiten', label: 'Neuigkeiten' },
    { id: 'details', href: '#/angaben', label: 'Meine Angaben' },
  ]);
  const orga = $derived([
    ...(role !== 'participant' ? [{ id: 'orga-list', href: '#/orga/teilnehmer', label: 'Teilnehmerliste' }] : []),
    ...(role === 'admin'
      ? [
          { id: 'admin-admission', href: '#/admin/zusagen', label: 'Zusagen' },
          { id: 'admin-invites', href: '#/admin/einladungen', label: 'Einladungen' },
          { id: 'admin-broadcast', href: '#/admin/rundmail', label: 'Rundmail' },
          { id: 'admin-settings', href: '#/admin/einstellungen', label: 'Einstellungen' },
        ]
      : role === 'helper'
        ? [
            { id: 'admin-broadcast', href: '#/admin/rundmail', label: 'Rundmail' },
            { id: 'admin-settings', href: '#/admin/dienste', label: 'Einstellungen' },
          ]
        : []),
  ]);
  const name = $derived(auth.profile?.name ?? '');
</script>

<nav>
  <div class="top">
    <a class="brand" href="#/"><Logo /><small>Spielewochenende</small></a>
    <span class="me">
      <i aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</i>
      <span class="nm">{name}</span>
      <button onclick={signOut}>Abmelden</button>
    </span>
  </div>
  <div class="items">
    {#each items as it}
      <a class:on={active === it.id} href={it.href}>{it.label}</a>
    {/each}
  </div>
  {#if orga.length}
    <div class="items orga">
      <span class="tagline">Orga</span>
      {#each orga as it}
        <a class:on={active === it.id} href={it.href}>{it.label}</a>
      {/each}
    </div>
  {/if}
</nav>

<style>
  nav { background: var(--ink); color: #fff; padding: 12px 16px 8px; font-weight: 800; font-size: 13px; letter-spacing: .02em; text-transform: uppercase; }
  a { text-decoration: none; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .brand { font-size: 19px; color: var(--lime); --logo-pip: var(--ink); line-height: .9; }
  .brand small { display: block; color: #fff; font-size: 11px; font-weight: 600; opacity: .75; letter-spacing: .04em; text-transform: uppercase; }
  /* Mobil: Menüpunkte brechen um, nichts versteckt sich hinter dem Rand */
  .items { display: flex; flex-wrap: wrap; column-gap: 18px; margin-top: 8px; }
  .items a { white-space: nowrap; min-height: 36px; display: inline-flex; align-items: center; }
  .orga { border-top: 1px solid rgba(255, 255, 255, .18); margin-top: 4px; padding-top: 2px; }
  .tagline { min-height: 36px; display: inline-flex; align-items: center; background: var(--lime); color: var(--ink); font-size: 10px; letter-spacing: .08em; padding: 0 6px; height: 18px; min-height: 0; align-self: center; border-radius: 2px; }
  .on { box-shadow: inset 0 -3px 0 var(--lime); }
  .me { display: flex; align-items: center; gap: 8px; text-transform: none; font-weight: 600; }
  .me i { width: 30px; height: 30px; border-radius: 50%; background: var(--lime); color: var(--ink); display: grid; place-items: center; font-style: normal; font-weight: 900; }
  .me button { background: none; border: 0; color: #fff; opacity: .75; cursor: pointer; font-size: 12px; text-decoration: underline; }
  .nm { display: none; }
  @media (min-width: 860px) {
    nav { padding: 14px 30px 8px; }
    .brand { font-size: 22px; }
    .items { column-gap: 24px; }
    .nm { display: inline; }
  }
</style>
