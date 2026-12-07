// Test-Pool für tools/shot-as.mjs: zwei Testpersonen, CATAN doppelt, freier Name, eigenes Spiel; räumt auf.
export default async (svc, me) => {
  const { data: ed } = await svc.from('editions').select('id').eq('is_active', true).single();
  await svc.from('games').upsert([
    { bgg_id: 13, name: 'CATAN', year: 1995, min_players: 3, max_players: 4, playing_time: 120, weight: 2.3 },
    { bgg_id: 230802, name: 'Azul', year: 2017, min_players: 2, max_players: 4, playing_time: 45, weight: 1.8 },
  ]);
  const ids = [];
  const reg = async (uid) => (await svc.from('registrations').insert({ edition_id: ed.id, profile_id: uid, status: 'confirmed', amount: 80 }).select('id').single()).data.id;
  const user = async (name) => { const { data } = await svc.auth.admin.createUser({ email: `lomitz-pool-${name.toLowerCase()}-${Date.now()}@example.com`, email_confirm: true, user_metadata: { name } }); ids.push(data.user.id); return data.user.id; };
  const mara = await user('Mara'); const tobi = await user('Tobi');
  const rm = await reg(mara), rt = await reg(tobi), rme = await reg(me);
  const { data: bg } = await svc.from('brought_games').insert([
    { registration_id: rm, bgg_id: 13 }, { registration_id: rm, bgg_id: 230802 },
    { registration_id: rt, bgg_id: 13 }, { registration_id: rt, free_name: 'Omas Quiz' },
    { registration_id: rme, free_name: 'Werwölfe' },
  ]).select('id, bgg_id');
  const azul = bg.find((b) => b.bgg_id === 230802).id;
  await svc.from('game_interest').insert([{ brought_game_id: azul, profile_id: tobi, kind: 'play' }, { brought_game_id: azul, profile_id: mara, kind: 'teach' }]);
  return async () => {
    for (const id of ids) await svc.auth.admin.deleteUser(id);
    await svc.from('games').delete().in('bgg_id', [13, 230802]);
  };
};
