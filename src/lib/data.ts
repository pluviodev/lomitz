import { supabase } from './supabase';
import type { EditionCore, PriceCategory, RegCore } from './core/types.ts';
import type { Answers } from './core/form.ts';
import type { Interest, InterestKind, PoolGame } from './core/games.ts';
import type { ScheduleItem } from './core/schedule.ts';
import type { CollectionItem, Wish } from './core/collection.ts';
import type { InfoSection } from './core/sections.ts';

export type Edition = EditionCore & {
  id: string; is_active: boolean; address: string; info_md: string; faq_md: string; reminder_days_before: number;
};
export type News = { id: string; edition_id: string; title: string; body_md: string; author_id: string | null; created_at: string };
export type Registration = RegCore & {
  edition_id: string;
  profile_id: string;
  price_category: PriceCategory;
  amount: number | null;
  paid: boolean;
  paid_at: string | null;
  answers: Answers;
  cancelled_at: string | null;
  leftover_choice: 'refund' | 'donate' | null;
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

export async function loadSchedule(editionId: string): Promise<ScheduleItem[]> {
  const { data, error } = await supabase.from('schedule_items').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as ScheduleItem[];
}

export async function loadNews(editionId: string): Promise<News[]> {
  const { data, error } = await supabase.from('news').select('*').eq('edition_id', editionId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as News[];
}

export async function profileNames(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return {};
  const { data } = await supabase.from('profile_names').select('id, name').in('id', uniq);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.name]));
}

export async function loadCollections(): Promise<CollectionItem[]> {
  const { data, error } = await supabase.from('collection_items').select('*');
  if (error) throw error;
  return (data ?? []) as CollectionItem[];
}

export async function loadWishes(editionId: string): Promise<Wish[]> {
  const { data, error } = await supabase.from('collection_wishes').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as Wish[];
}

export async function myCollectionPublic(): Promise<boolean> {
  const { data: u } = await supabase.auth.getUser();
  const { data } = await supabase.from('profiles').select('collection_public').eq('id', u.user!.id).single();
  return !!data?.collection_public;
}

export async function loadSections(editionId: string): Promise<InfoSection[]> {
  const { data, error } = await supabase.from('info_sections').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as InfoSection[];
}
