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
  let colId = '';
  it('Teilnehmer legt Spiel in die Sammlung und bringt es mit', async () => {
    const c = await users.participant.client.from('collection_games')
      .insert({ profile_id: users.participant.id, free_name: 'Testspiel' }).select('id').single();
    expect(c.error).toBeNull();
    colId = c.data!.id;
    const { data, error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.participant, collection_id: colId }).select('id').single();
    expect(error).toBeNull();
    gameId = data!.id;
  });
  it('… aber nicht zu fremder Anmeldung', async () => {
    const { error } = await users.participant.client.from('brought_games')
      .insert({ registration_id: regs.helper, collection_id: colId });
    expect(error?.code).toBe('42501');
  });
  it('… und niemand bringt ein fremdes Sammlungsspiel mit', async () => {
    const { error } = await users.helper.client.from('brought_games')
      .insert({ registration_id: regs.helper, collection_id: colId });
    expect(error?.code).toBe('42501');
  });
  it('Pool zeigt Spiel mit Namen, ohne Anmeldedetails', async () => {
    const { data } = await users.helper.client.from('pool_games').select('*').eq('edition_id', editionId);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ id: gameId, collection_id: colId, owner_name: 'Test Teilnehmer', free_name: 'Testspiel' });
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
  it('anonym sieht keinen Pool und keine Sammlung', async () => {
    expect((await anon.from('pool_games').select('id')).data ?? []).toHaveLength(0);
    expect((await anon.from('collection_items').select('id')).data ?? []).toHaveLength(0);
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
  it('Ablaufpunkte: Orga (Helfer + Admin) legt an, Teilnehmer nicht', async () => {
    const row = { edition_id: editionId, day: '2030-01-01', time: '18:00', title: 'Essen', sort: 0 };
    const p = await users.participant.client.from('schedule_items').insert(row);
    expect(p.error?.code).toBe('42501');
    const h = await users.helper.client.from('schedule_items').insert({ ...row, title: 'Helfer' });
    expect(h.error).toBeNull();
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

describe('Sammlung und Wünsche', () => {
  let colId = '';
  let activeId = '';
  beforeAll(async () => {
    const { data: ed } = await service.from('editions').select('id').eq('is_active', true).single();
    activeId = ed!.id;
    const c = await service.from('collection_games')
      .insert({ profile_id: users.participant.id, free_name: 'Heimspiel' }).select('id').single();
    if (c.error) throw c.error;
    colId = c.data.id;
  });
  const wish = (who: 'participant' | 'helper', edition = activeId) =>
    users[who].client.from('game_wishes').insert({ collection_game_id: colId, edition_id: edition, profile_id: users[who].id });

  it('privat: andere sehen sie weder in der Tabelle noch in der Sicht', async () => {
    expect((await users.helper.client.from('collection_games').select('id').eq('id', colId)).data ?? []).toHaveLength(0);
    expect((await users.helper.client.from('collection_items').select('id').eq('id', colId)).data ?? []).toHaveLength(0);
    expect((await users.participant.client.from('collection_items').select('id').eq('id', colId)).data).toHaveLength(1);
  });
  it('privat: wünschen geht nicht', async () => {
    expect((await wish('helper')).error?.code).toBe('42501');
  });
  it('sichtbar: andere sehen sie und dürfen sich etwas wünschen', async () => {
    const u = await users.participant.client.from('profiles').update({ collection_public: true }).eq('id', users.participant.id).select('id');
    expect(u.data).toHaveLength(1);
    const v = await users.helper.client.from('collection_items').select('owner_name').eq('id', colId);
    expect(v.data).toEqual([{ owner_name: 'Test Teilnehmer' }]);
    expect((await wish('helper')).error).toBeNull();
  });
  it('eigene Spiele und alte Ausgaben kann man sich nicht wünschen', async () => {
    expect((await wish('participant')).error?.code).toBe('42501');
    expect((await wish('helper', editionId)).error?.code).toBe('42501');
  });
  it('Besitzer und Wünschender sehen den Wunsch, Dritte nicht', async () => {
    const o = await users.participant.client.from('collection_wishes').select('profile_id, name').eq('collection_game_id', colId);
    expect(o.data).toEqual([{ profile_id: users.helper.id, name: 'Test helper' }]);
    expect((await users.helper.client.from('collection_wishes').select('profile_id').eq('collection_game_id', colId)).data).toHaveLength(1);
    expect((await users.admin.client.from('collection_wishes').select('profile_id').eq('collection_game_id', colId)).data ?? []).toHaveLength(0);
    expect((await users.admin.client.from('game_wishes').select('profile_id').eq('collection_game_id', colId)).data ?? []).toHaveLength(0);
  });
  it('fremde Sammlung nicht änderbar oder löschbar', async () => {
    const u = await users.helper.client.from('collection_games').update({ free_name: 'gehackt' }).eq('id', colId).select('id');
    const d = await users.helper.client.from('collection_games').delete().eq('id', colId).select('id');
    expect(u.data ?? []).toHaveLength(0);
    expect(d.data ?? []).toHaveLength(0);
  });
  it('ein BGG-Spiel nur einmal pro Sammlung', async () => {
    await service.from('games').upsert({ bgg_id: 9_999_001, name: 'RLS-Testspiel' });
    const a = await users.participant.client.from('collection_games').insert({ profile_id: users.participant.id, bgg_id: 9_999_001 });
    const b = await users.participant.client.from('collection_games').insert({ profile_id: users.participant.id, bgg_id: 9_999_001 });
    expect(a.error).toBeNull();
    expect(b.error?.code).toBe('23505');
    await service.from('collection_games').delete().eq('bgg_id', 9_999_001);
    await service.from('games').delete().eq('bgg_id', 9_999_001);
  });
});

describe('Neue Ausgabe', () => {
  const made: string[] = [];
  afterAll(async () => {
    for (const id of made) await service.from('editions').delete().eq('id', id);
  });
  const args = (slug: string) => ({
    p_source: editionId, p_slug: slug, p_title: 'Kopie', p_starts: '2031-01-01', p_ends: '2031-01-02', p_activate: false,
  });

  it('nur Admin', async () => {
    const { error } = await users.helper.client.rpc('new_edition', args(`copy-h-${stamp}`));
    expect(error?.code).toBe('42501');
  });
  it('kopiert Einstellungen und verschiebt den Ablaufplan', async () => {
    await service.from('schedule_items').insert({ edition_id: editionId, day: '2030-01-02', time: '10:00', title: 'Frühstück', sort: 1 });
    const { data: id, error } = await users.admin.client.rpc('new_edition', args(`copy-a-${stamp}`));
    expect(error).toBeNull();
    made.push(id as string);
    const { data: ed } = await service.from('editions').select('title, is_active, form_config, starts_on').eq('id', id).single();
    expect(ed).toMatchObject({ title: 'Kopie', is_active: false, starts_on: '2031-01-01' });
    const { data: src } = await service.from('editions').select('form_config').eq('id', editionId).single();
    expect(ed!.form_config).toEqual(src!.form_config);
    const { data: items } = await service.from('schedule_items').select('day, title').eq('edition_id', id).order('day');
    expect(items!.map((i) => i.day)).toContain('2031-01-02');
  });
  it('Kurzname muss neu sein', async () => {
    const { error } = await users.admin.client.rpc('new_edition', args(`copy-a-${stamp}`));
    expect(error?.code).toBe('23505');
  });
});

describe('FAQ & Haus', () => {
  const made: string[] = [];
  afterAll(async () => {
    for (const id of made) await service.from('editions').delete().eq('id', id);
  });
  it('Dienste: Orga (Helfer + Admin) pflegt, Teilnehmer nicht', async () => {
    const row = { edition_id: editionId, name: 'RLS-Dienst', sort: 0 };
    expect((await users.participant.client.from('duties').insert(row)).error?.code).toBe('42501');
    const h = await users.helper.client.from('duties').insert(row).select('id');
    expect(h.error).toBeNull();
    expect(h.data).toHaveLength(1);
  });
  it('Orga (Helfer + Admin) legt Abschnitte an, Teilnehmer nicht', async () => {
    const row = { edition_id: editionId, kind: 'house', title: 'Hausordnung', body_md: 'Nicht rauchen', sort: 0 };
    expect((await users.participant.client.from('info_sections').insert(row)).error?.code).toBe('42501');
    expect((await users.helper.client.from('info_sections').insert({ ...row, title: 'Helfer' })).error).toBeNull();
    const a = await users.admin.client.from('info_sections').insert(row).select('id');
    expect(a.error).toBeNull();
    expect(a.data).toHaveLength(1);
  });
  it('falsche Art wird abgelehnt', async () => {
    const { error } = await users.admin.client.from('info_sections').insert({ edition_id: editionId, kind: 'quatsch', title: 'x' });
    expect(error?.code).toBe('23514');
  });
  it('neue Ausgabe übernimmt die Abschnitte', async () => {
    const { data: id, error } = await users.admin.client.rpc('new_edition', {
      p_source: editionId, p_slug: `faq-${stamp}`, p_title: 'Kopie FAQ', p_starts: '2032-01-01', p_ends: '2032-01-02', p_activate: false,
    });
    expect(error).toBeNull();
    made.push(id as string);
    const { data } = await service.from('info_sections').select('title, kind').eq('edition_id', id).order('title');
    expect(data).toEqual([{ title: 'Hausordnung', kind: 'house' }, { title: 'Helfer', kind: 'house' }]);
  });
});
