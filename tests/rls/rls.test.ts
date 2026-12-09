import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_URL!;
const pub = process.env.SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

const service = createClient(url, secret, noSession);
const anon = createClient(url, pub, noSession);

type Role = 'participant' | 'helper' | 'admin';
const stamp = Date.now();
const password = `T-${stamp}-${Math.random().toString(36).slice(2)}`;
const users = {} as Record<Role, { id: string; client: SupabaseClient }>;
const regs = {} as Record<'participant' | 'helper', string>;
let editionId = '';

async function makeUser(role: Role) {
  const email = `lomitz-rls-${role}-${stamp}@example.com`;
  const { data, error } = await service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: `Test ${role}` },
  });
  if (error) throw error;
  const id = data.user!.id;
  if (role !== 'participant') {
    const r = await service.from('profiles').update({ role }).eq('id', id);
    if (r.error) throw r.error;
  }
  const client = createClient(url, pub, noSession);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  users[role] = { id, client };
}

beforeAll(async () => {
  const e = await service.from('editions')
    .insert({ slug: `rls-${stamp}`, title: 'RLS-Test', starts_on: '2030-01-01', ends_on: '2030-01-02' })
    .select('id').single();
  if (e.error) throw e.error;
  editionId = e.data.id;
  for (const r of ['participant', 'helper', 'admin'] as Role[]) await makeUser(r);
  for (const r of ['participant', 'helper'] as const) {
    const g = await service.from('registrations')
      .insert({ edition_id: editionId, profile_id: users[r].id, answers: { notes: `geheim ${r}` } })
      .select('id').single();
    if (g.error) throw g.error;
    regs[r] = g.data.id;
  }
  const i = await service.from('invites')
    .insert({ edition_id: editionId, code: `rlstest${stamp}`, label: 'RLS', kind: 'normal' });
  if (i.error) throw i.error;
});

afterAll(async () => {
  for (const u of Object.values(users)) await service.auth.admin.deleteUser(u.id);
  if (editionId) await service.from('editions').delete().eq('id', editionId);
});

describe('anonym', () => {
  it('sieht keine Anmeldungen und Profile', async () => {
    const a = await anon.from('registrations').select('id');
    const b = await anon.from('profiles').select('id');
    expect(a.data ?? []).toHaveLength(0);
    expect(b.data ?? []).toHaveLength(0);
  });
  it('sieht portal_info der aktiven Ausgabe', async () => {
    const { data, error } = await anon.from('portal_info').select('title');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
});

describe('Teilnehmer', () => {
  const p = () => users.participant.client;

  it('sieht nur die eigene Anmeldung', async () => {
    const { data } = await p().from('registrations').select('id').eq('edition_id', editionId);
    expect(data?.map((r) => r.id)).toEqual([regs.participant]);
  });
  it('darf eigene Antworten ändern', async () => {
    const { data, error } = await p().from('registrations')
      .update({ answers: { notes: 'neu' } }).eq('id', regs.participant).select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
  it('darf Bezahlt nicht setzen', async () => {
    const { error } = await p().from('registrations').update({ paid: true }).eq('id', regs.participant);
    expect(error?.code).toBe('42501');
  });
  it('darf sich nicht selbst zur Orga machen', async () => {
    const { error } = await p().from('registrations').update({ is_orga: true }).eq('id', regs.participant);
    expect(error?.code).toBe('42501');
  });
  it('darf sich nicht selbst zusagen', async () => {
    const { error } = await p().from('registrations').update({ status: 'confirmed' }).eq('id', regs.participant);
    expect(error?.code).toBe('42501');
  });
  it('kann fremde Anmeldung nicht ändern', async () => {
    const { data } = await p().from('registrations')
      .update({ answers: { hack: true } }).eq('id', regs.helper).select('id');
    expect(data ?? []).toHaveLength(0);
  });
  it('sieht keine Einladungslinks', async () => {
    const { data } = await p().from('invites').select('id');
    expect(data ?? []).toHaveLength(0);
  });
  it('darf sich nicht zum Admin machen', async () => {
    const { error } = await p().from('profiles').update({ role: 'admin' }).eq('id', users.participant.id);
    expect(error?.code).toBe('42501');
  });
  it('darf den eigenen Namen ändern', async () => {
    const { error } = await p().from('profiles').update({ name: 'Test Teilnehmer' }).eq('id', users.participant.id);
    expect(error).toBeNull();
  });
});

describe('Orga-Helfer', () => {
  const h = () => users.helper.client;

  it('sieht alle Anmeldungen der Ausgabe', async () => {
    const { data } = await h().from('registrations').select('id').eq('edition_id', editionId);
    expect(data).toHaveLength(2);
  });
  it('darf Bezahlt setzen', async () => {
    const { data, error } = await h().from('registrations')
      .update({ paid: true, paid_at: new Date().toISOString() }).eq('id', regs.participant).select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
  it('darf keinen Status setzen', async () => {
    const { error } = await h().from('registrations').update({ status: 'confirmed' }).eq('id', regs.participant);
    expect(error?.code).toBe('42501');
  });
  it('sieht keine Einladungslinks', async () => {
    const { data } = await h().from('invites').select('id');
    expect(data ?? []).toHaveLength(0);
  });
});

describe('Admin', () => {
  const a = () => users.admin.client;

  it('sieht Einladungslinks', async () => {
    const { data } = await a().from('invites').select('id').eq('edition_id', editionId);
    expect(data).toHaveLength(1);
  });
  it('darf Status setzen', async () => {
    const { error } = await a().from('registrations').update({ status: 'confirmed' }).eq('id', regs.participant);
    expect(error).toBeNull();
  });
});

describe('Spiele', () => {
  let gameId = '';
  it('Teilnehmer trägt eigenes Spiel ein', async () => {
    const { data, error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.participant, free_name: 'Testspiel' }).select('id').single();
    expect(error).toBeNull();
    gameId = data!.id;
  });
  it('… aber nicht zu fremder Anmeldung', async () => {
    const { error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.helper, free_name: 'Fremd' });
    expect(error?.code).toBe('42501');
  });
  it('Pool zeigt Spiel mit Namen, ohne Anmeldedetails', async () => {
    const { data } = await users.helper.client.from('pool_games').select('*').eq('edition_id', editionId);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ id: gameId, owner_name: 'Test Teilnehmer', free_name: 'Testspiel' });
    expect(Object.keys(data![0])).not.toContain('answers');
  });
  it('Interesse nur für sich selbst', async () => {
    const ok = await users.helper.client.from('game_interest')
      .insert({ brought_game_id: gameId, profile_id: users.helper.id, kind: 'play' });
    expect(ok.error).toBeNull();
    const bad = await users.helper.client.from('game_interest')
      .insert({ brought_game_id: gameId, profile_id: users.participant.id, kind: 'play' });
    expect(bad.error?.code).toBe('42501');
    const { data } = await users.participant.client.from('pool_interest').select('name, kind').eq('brought_game_id', gameId);
    expect(data).toEqual([{ name: 'Test helper', kind: 'play' }]);
  });
  it('fremdes Spiel nicht löschbar', async () => {
    const { data } = await users.helper.client.from('brought_games').delete().eq('id', gameId).select('id');
    expect(data ?? []).toHaveLength(0);
  });
  it('anonym sieht keinen Pool', async () => {
    const { data } = await anon.from('pool_games').select('id');
    expect(data ?? []).toHaveLength(0);
  });
});

describe('Löschen', () => {
  it('Teilnehmer und Helfer können Anmeldungen nicht löschen', async () => {
    const a = await users.participant.client.from('registrations').delete().eq('id', regs.participant).select('id');
    const b = await users.helper.client.from('registrations').delete().eq('id', regs.participant).select('id');
    expect(a.data ?? []).toHaveLength(0);
    expect(b.data ?? []).toHaveLength(0);
  });
  it('Admin kann Einladungslinks löschen', async () => {
    const { data: inv } = await service.from('invites')
      .insert({ edition_id: editionId, code: `rlsdel${stamp}`, label: 'weg', kind: 'normal' }).select('id').single();
    const { data } = await users.admin.client.from('invites').delete().eq('id', inv!.id).select('id');
    expect(data).toHaveLength(1);
  });
});

describe('Anmelde-Funktion', () => {
  it('ist für angemeldete Nutzer gesperrt', async () => {
    const { error } = await users.admin.client.rpc('register_participant', {
      p_code: 'x'.repeat(12), p_profile: users.admin.id, p_answers: {}, p_price_category: 'regular', p_amount: 80,
    });
    expect(error?.code).toBe('42501');
  });
});

describe('Sichten und Absage', () => {
  it('participants_public zeigt Zugesagte ohne Antworten', async () => {
    const { data } = await users.helper.client.from('participants_public').select('*').eq('edition_id', editionId);
    expect(data).toEqual([{ edition_id: editionId, name: 'Test Teilnehmer' }]);
  });
  it('Teilnehmer kann selbst absagen, cancelled_at wird gesetzt', async () => {
    const { data, error } = await users.participant.client.from('registrations')
      .update({ status: 'cancelled' }).eq('id', regs.participant).select('status, cancelled_at').single();
    expect(error).toBeNull();
    expect(data?.status).toBe('cancelled');
    expect(data?.cancelled_at).not.toBeNull();
  });
});

describe('Admin löscht Anmeldung', () => {
  it('Anmeldung weg, Account bleibt', async () => {
    const { data, error } = await users.admin.client.from('registrations').delete().eq('id', regs.helper).select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    const { data: prof } = await service.from('profiles').select('id').eq('id', users.helper.id);
    expect(prof).toHaveLength(1);
  });
});

describe('M4: Einstellungen, Ablauf, Neuigkeiten, Rollen', () => {
  it('Teilnehmer und Helfer ändern keine Ausgabe, Admin schon', async () => {
    for (const r of ['participant', 'helper'] as const) {
      const { data } = await users[r].client.from('editions').update({ title: 'gehackt' }).eq('id', editionId).select('id');
      expect(data ?? []).toHaveLength(0);
    }
    const { data, error } = await users.admin.client.from('editions')
      .update({ title: 'RLS-Test neu', form_config: { fixed: { cooking: false, children: true, reduced: false, notes: true }, custom: [] } })
      .eq('id', editionId).select('title');
    expect(error).toBeNull();
    expect(data).toEqual([{ title: 'RLS-Test neu' }]);
  });
  it('Ablaufpunkte: nur Admin legt an', async () => {
    const row = { edition_id: editionId, day: '2030-01-01', time: '18:00', title: 'Essen', sort: 0 };
    const p = await users.participant.client.from('schedule_items').insert(row);
    expect(p.error?.code).toBe('42501');
    const h = await users.helper.client.from('schedule_items').insert(row);
    expect(h.error?.code).toBe('42501');
    const a = await users.admin.client.from('schedule_items').insert(row).select('id');
    expect(a.error).toBeNull();
    expect(a.data).toHaveLength(1);
  });
  it('Neuigkeiten: Helfer schreibt, Teilnehmer nicht, alle lesen', async () => {
    const p = await users.participant.client.from('news').insert({ edition_id: editionId, title: 'x', author_id: users.participant.id });
    expect(p.error?.code).toBe('42501');
    const h = await users.helper.client.from('news')
      .insert({ edition_id: editionId, title: 'Hallo', author_id: users.helper.id }).select('id').single();
    expect(h.error).toBeNull();
    const { data } = await users.participant.client.from('news').select('title').eq('id', h.data!.id);
    expect(data).toEqual([{ title: 'Hallo' }]);
  });
  it('Rollen: Helfer vergibt keine, Admin schon', async () => {
    const h = await users.helper.client.from('profiles').update({ role: 'helper' }).eq('id', users.participant.id).select('id');
    expect(h.data ?? []).toHaveLength(0);
    const a = await users.admin.client.from('profiles').update({ role: 'helper' }).eq('id', users.participant.id).select('role');
    expect(a.data).toEqual([{ role: 'helper' }]);
    await service.from('profiles').update({ role: 'participant' }).eq('id', users.participant.id);
  });
  it('Helfer sieht alle Profile (für die Teilnehmerliste), Teilnehmer nur sich', async () => {
    const h = await users.helper.client.from('profiles').select('id').in('id', [users.participant.id, users.admin.id]);
    expect(h.data).toHaveLength(2);
    const p = await users.participant.client.from('profiles').select('id').in('id', [users.helper.id, users.admin.id]);
    expect(p.data ?? []).toHaveLength(0);
  });
});
