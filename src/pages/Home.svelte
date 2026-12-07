<script lang="ts">
  import { onMount } from 'svelte';
  import headImg from '../../assets/fotos/spielabend-verwaschen.jpg';
  import { supabase } from '../lib/supabase';
  import { auth } from '../lib/session.svelte';
  import Nav from '../components/Nav.svelte';

  let name = $state('');

  onMount(async () => {
    const { data } = await supabase.from('profiles').select('name').eq('id', auth.session!.user.id).maybeSingle();
    name = data?.name ?? '';
  });
</script>

<Nav {name} active="home" />
<header class="head" style={`background-image:url(${headImg})`}>
  <h1 class="h-display">Moin{name ? ` ${name.split(' ')[0]}` : ''}!</h1>
</header>
<section class="cell">
  <div class="lab">Dein Lomitz</div>
  <p>Hier siehst du bald deinen Anmeldestatus, den Beitrag und deine Spiele.</p>
</section>

<style>
  .head { height: 170px; background-size: cover; background-position: center; display: flex; align-items: flex-end; padding: 0 16px 20px; }
  h1 { font-size: clamp(40px, 11vw, 64px); background: var(--lime); padding: 6px 14px 2px; display: inline-block; }
  .cell { padding: 24px 16px; border-bottom: 2px solid var(--ink); }
  .lab { font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  @media (min-width: 700px) {
    .head { height: 210px; padding: 0 40px 26px; }
    .cell { padding: 26px 40px; }
  }
</style>
