import { createClient } from 'npm:@supabase/supabase-js@2';

function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  return keys.default ?? Object.values(keys)[0];
}

export const service = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://pluviodev.github.io/lomitz/';

export type Caller = { id: string; role: 'participant' | 'helper' | 'admin'; name: string; email: string };

/** Eingeloggte Person aus dem Authorization-Header, sonst null. */
export async function caller(req: Request): Promise<Caller | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await service.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await service.from('profiles').select('role, name, email').eq('id', data.user.id).maybeSingle();
  return p ? { id: data.user.id, role: p.role, name: p.name, email: p.email } : null;
}
