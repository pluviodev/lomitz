import { supabase } from './supabase';
import type { EditionCore, PriceCategory, RegCore } from './core/types.ts';
import type { Answers } from './core/form.ts';
import type { Interest, InterestKind, PoolGame } from './core/games.ts';

export type Edition = EditionCore & { id: string; is_active: boolean; info_md: string };
export type Registration = RegCore & {
  edition_id: string;
  profile_id: string;
  price_category: PriceCategory;
  amount: number | null;
  paid: boolean;
  paid_at: string | null;
  answers: Answers;
  cancelled_at: string | null;
};

export async function activeEdition(): Promise<Edition> {
  const { data, error } = await supabase.from('editions').select('*').eq('is_active', true).single();
  if (error) throw error;
  return data as Edition;
}

export async function myRegistration(editionId: string): Promise<Registration | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data, error } = await supabase.from('registrations').select('*')
    .eq('edition_id', editionId).eq('profile_id', u.user.id).maybeSingle();
  if (error) throw error;
  return data as Registration | null;
}

/** Ruft eine Edge Function; JSON-Antworten mit Fehlerstatus (z. B. 403) werden trotzdem zurückgegeben. */
export async function callFunction<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { return (await ctx.json()) as T; } catch { /* kein JSON → unten werfen */ }
    }
    throw error;
  }
  return data as T;
}

export async function loadPool(editionId: string): Promise<PoolGame[]> {
  const { data, error } = await supabase.from('pool_games').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as PoolGame[];
}

export async function loadInterest(gameIds: string[]): Promise<Interest[]> {
  if (!gameIds.length) return [];
  const { data, error } = await supabase.from('pool_interest').select('*').in('brought_game_id', gameIds);
  if (error) throw error;
  return (data ?? []) as Interest[];
}

export async function setInterest(gameIds: string[], kind: InterestKind, on: boolean): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  const me = u.user!.id;
  if (on) {
    await supabase.from('game_interest').insert({ brought_game_id: gameIds[0], profile_id: me, kind });
  } else {
    await supabase.from('game_interest').delete().in('brought_game_id', gameIds).eq('profile_id', me).eq('kind', kind);
  }
}