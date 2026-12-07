import { json, serve } from '../_shared/http.ts';
import { caller, service } from '../_shared/clients.ts';

// Löscht den eigenen Account; Profil, Anmeldungen und Spiele fallen per Fremdschlüssel mit weg.
serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: 'unauthorized' }, 401);
  const { error } = await service.auth.admin.deleteUser(me.id);
  if (error) throw error;
  return json({ ok: true });
});
