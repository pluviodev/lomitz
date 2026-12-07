<script lang="ts">
  import { onMount } from 'svelte';
  import { auth, initAuth } from './lib/session.svelte';
  import { parseRoute, type Route } from './lib/router';
  import Portal from './pages/Portal.svelte';
  import NotFound from './pages/NotFound.svelte';
  import Home from './pages/Home.svelte';

  let route = $state<Route>(parseRoute(location.hash));

  onMount(() => {
    initAuth().then(() => (route = parseRoute(location.hash)));
    const onHash = () => (route = parseRoute(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  });
</script>

{#if !auth.ready}
  <div class="boot" aria-busy="true"></div>
{:else if !auth.session}
  <Portal />
{:else if route.name === 'notfound'}
  <NotFound />
{:else}
  <Home />
{/if}

<style>
  .boot { min-height: 100vh; background: var(--lime); }
</style>
