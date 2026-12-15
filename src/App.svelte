<script lang="ts">
  import { onMount } from 'svelte';
  import { auth, initAuth } from './lib/session.svelte';
  import { parseRoute, type Route } from './lib/router';
  import Portal from './pages/Portal.svelte';
  import NotFound from './pages/NotFound.svelte';
  import Home from './pages/Home.svelte';
  import Invite from './pages/Invite.svelte';
  import MyDetails from './pages/MyDetails.svelte';
  import AdminInvites from './pages/AdminInvites.svelte';
  import AdminAdmission from './pages/AdminAdmission.svelte';
  import Games from './pages/Games.svelte';
  import AddGame from './pages/AddGame.svelte';
  import Info from './pages/Info.svelte';
  import FaqHouse from './pages/FaqHouse.svelte';
  import AdminSections from './pages/AdminSections.svelte';
  import News from './pages/News.svelte';
  import Forum from './pages/Forum.svelte';
  import ForumTopic from './pages/ForumTopic.svelte';
  import Rides from './pages/Rides.svelte';
  import OrgaList from './pages/OrgaList.svelte';
  import AdminSettings from './pages/AdminSettings.svelte';
  import AdminSchedule from './pages/AdminSchedule.svelte';
  import AdminDuties from './pages/AdminDuties.svelte';
  import AdminRoles from './pages/AdminRoles.svelte';
  import AdminBroadcast from './pages/AdminBroadcast.svelte';

  let route = $state<Route>(parseRoute(location.hash));
  const isOrga = $derived(auth.profile?.role === 'helper' || auth.profile?.role === 'admin');

  onMount(() => {
    initAuth().then(() => (route = parseRoute(location.hash)));
    const onHash = () => (route = parseRoute(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  });
</script>

{#if !auth.ready}
  <div class="boot" aria-busy="true"></div>
{:else if route.name === 'invite'}
  <Invite code={route.code} />
{:else if !auth.session}
  <Portal />
{:else if route.name === 'home'}
  <Home />
{:else if route.name === 'games'}
  <Games />
{:else if route.name === 'add-game'}
  <AddGame link={route.link} />
{:else if route.name === 'info'}
  <Info />
{:else if route.name === 'faq'}
  <FaqHouse />
{:else if route.name === 'news'}
  <News />
{:else if route.name === 'forum'}
  <Forum />
{:else if route.name === 'forum-topic'}
  {#key route.id}<ForumTopic id={route.id} />{/key}
{:else if route.name === 'rides'}
  <Rides />
{:else if route.name === 'details'}
  <MyDetails />
{:else if route.name === 'orga-list' && isOrga}
  <OrgaList />
{:else if route.name === 'admin-settings' && auth.profile?.role === 'admin'}
  <AdminSettings />
{:else if route.name === 'admin-schedule' && isOrga}
  <AdminSchedule />
{:else if route.name === 'admin-duties' && isOrga}
  <AdminDuties />
{:else if route.name === 'admin-faq' && isOrga}
  <AdminSections />
{:else if route.name === 'admin-roles' && auth.profile?.role === 'admin'}
  <AdminRoles />
{:else if route.name === 'admin-broadcast' && isOrga}
  <AdminBroadcast />
{:else if route.name === 'admin-invites' && auth.profile?.role === 'admin'}
  <AdminInvites />
{:else if route.name === 'admin-admission' && auth.profile?.role === 'admin'}
  <AdminAdmission />
{:else}
  <NotFound />
{/if}

<style>
  .boot { min-height: 100vh; background: var(--lime); }
</style>
