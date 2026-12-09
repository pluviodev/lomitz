<script lang="ts">
  import { onMount } from 'svelte';
  import Nav from '../components/Nav.svelte';
  import AdminTabs from '../components/AdminTabs.svelte';
  import { auth, type Profile } from '../lib/session.svelte';
  import { supabase } from '../lib/supabase';

  type Role = Profile['role'];
  const ROLES: { r: Role; l: string }[] = [
    { r: 'participant', l: 'Teilnehmer' }, { r: 'helper', l: 'Orga-Helfer' }, { r: 'admin', l: 'Admin' },
  ];
  let people = $state<Profile[]>([]);
  let q = $state('');
  let msg = $state<string | null>(null);

  onMount(async () => {
    const { data } = await supabase.from('profiles').select('id, name, email, role');
    people = ((data ?? []) as Profile[]).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  });

  const shown = $derived(people.filter((p) =>
    !q.trim() || `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase())));

  async function setRole(p: Profile, role: Role) {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', p.id);
    msg = error ? 'Das hat nicht geklappt.' : `${p.name} ist jetzt ${ROLES.find((x) => x.r === role)!.l}.`;
    if (!error) people = people.map((x) => (x.id === p.id ? { ...x, role } : x));
  }
</script>

<Nav active="admin-settings" />
<main class="page">
  <h1 class="h-display">Rollen</h1>
  <AdminTabs active="roles" />
  <p class="expl"><b>Orga-Helfer</b> sehen alle Angaben, setzen Bezahlt-Haken und schreiben Neuigkeiten. <b>Admins</b> dürfen alles. Deine eigene Rolle kannst du hier nicht ändern.</p>
  <input class="input search" bind:value={q} placeholder="Name oder Mail suchen" aria-label="Suchen" />
  {#if msg}<p class="notice" role="status">{msg}</p>{/if}
  {#each shown as p (p.id)}
    <div class="person">
      <span><b>{p.name}</b><small>{p.email}</small></span>
      <select class="input" value={p.role} disabled={p.id === auth.profile?.id} aria-label="Rolle von {p.name}"
        onchange={(e) => setRole(p, e.currentTarget.value as Role)}>
        {#each ROLES as x}<option value={x.r}>{x.l}</option>{/each}
      </select>
    </div>
  {/each}
</main>

<style>
  .expl { font-size: 14px; max-width: 680px; }
  .search { max-width: 420px; margin-bottom: 12px; }
  .person { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); max-width: 680px; }
  .person small { display: block; font-size: 13px; opacity: .7; }
  .person .input { width: auto; padding: 8px 10px; }
</style>
