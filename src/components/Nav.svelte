<script lang="ts">
  import { signOut } from '../lib/session.svelte';
  import Logo from './Logo.svelte';
  let { name, active }: { name: string; active: string } = $props();
  const items = [{ id: 'home', href: '#/', label: 'Mein Lomitz' }];
</script>

<nav>
  <a class="brand" href="#/"><Logo /><small>Spielewochenende</small></a>
  {#each items as it}
    <a class:on={active === it.id} href={it.href}>{it.label}</a>
  {/each}
  <span class="me">
    <i aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</i>
    <span class="nm">{name}</span>
    <button onclick={signOut}>Abmelden</button>
  </span>
</nav>

<style>
  nav { background: var(--ink); color: #fff; display: flex; align-items: center; gap: 18px; padding: 12px 16px; font-weight: 800; font-size: 13px; letter-spacing: .02em; text-transform: uppercase; flex-wrap: wrap; }
  a { text-decoration: none; }
  .brand { font-size: 22px; color: var(--lime); --logo-pip: var(--ink); line-height: .9; margin-right: 6px; }
  .brand small { display: block; color: #fff; font-size: 11px; font-weight: 600; opacity: .75; letter-spacing: .04em; text-transform: uppercase; }
  .on { box-shadow: inset 0 -3px 0 var(--lime); padding-bottom: 4px; }
  .me { margin-left: auto; display: flex; align-items: center; gap: 10px; text-transform: none; font-weight: 600; }
  .me i { width: 30px; height: 30px; border-radius: 50%; background: var(--lime); color: var(--ink); display: grid; place-items: center; font-style: normal; font-weight: 900; }
  .me button { background: none; border: 0; color: #fff; opacity: .75; cursor: pointer; font-size: 12px; text-decoration: underline; }
  @media (max-width: 520px) { .nm { display: none; } nav { gap: 12px; padding: 12px; } .brand { font-size: 19px; } .me { gap: 8px; } }
  @media (min-width: 700px) { nav { padding: 14px 30px; gap: 24px; } }
</style>
