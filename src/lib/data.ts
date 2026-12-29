import { supabase } from './supabase';
import type { EditionCore, PriceCategory, RegCore } from './core/types.ts';
import type { Answers } from './core/form.ts';
import type { Interest, InterestKind, PoolGame } from './core/games.ts';
import type { ScheduleItem } from './core/schedule.ts';
import type { CollectionItem } from './core/collection.ts';
import type { InfoSection } from './core/sections.ts';
import type { Duty } from './core/commitment.ts';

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
  committed_at: string | null;
  reserved_until: string | null;
  arrival_day: string | null;
  departure_day: string | null;
  details_done_at: string | null;
  ride_mode: 'car' | 'seek' | 'self' | null;
  ride_from: string;
  ride_seats: number | null;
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

export async function loadSections(editionId: string): Promise<InfoSection[]> {
  const { data, error } = await supabase.from('info_sections').select('*').eq('edition_id', editionId);
  if (error) throw error;
  return (data ?? []) as InfoSection[];
}

export async function myOpening(registrationId: string): Promise<string | null> {
  const { data } = await supabase.from('my_opening').select('opens_at').eq('registration_id', registrationId).maybeSingle();
  return (data?.opens_at as string | null) ?? null;
}

export async function myWaitlistPosition(): Promise<number | null> {
  const { data } = await supabase.rpc('my_waitlist_position');
  return (data as number | null) ?? null;
}

export async function loadDuties(editionId: string): Promise<Duty[]> {
  const { data, error } = await supabase.from('duties').select('id, name, sort, days').eq('edition_id', editionId).order('sort');
  if (error) throw error;
  return (data ?? []) as Duty[];
}

export async function loadChoices(registrationIds: string[]): Promise<{ registration_id: string; day: string; duty_id: string | null }[]> {
  if (!registrationIds.length) return [];
  const { data } = await supabase.from('duty_choices').select('registration_id, day, duty_id').in('registration_id', registrationIds);
  return (data ?? []) as { registration_id: string; day: string; duty_id: string | null }[];
}

/** Eigener Status in der aktiven Ausgabe (für Menü: Forum/Mitfahren nur für „Dabei“). Einmal je Sitzung geladen. */
let statusCache: Promise<string | null> | null = null;
export function myStatus(): Promise<string | null> {
  statusCache ??= (async () => {
    try {
      const ed = await activeEdition();
      return (await myRegistration(ed.id))?.status ?? null;
    } catch {
      return null;
    }
  })();
  return statusCache;
}
export function resetMyStatus(): void {
  statusCache = null;
}

export type RideRequest = {
  id: string; status: 'open' | 'accepted' | 'declined' | 'withdrawn'; created_at: string; from_reg: string; to_reg: string;
  outgoing: boolean; other_name: string; other_mode: 'car' | 'seek'; other_from: string;
};

export async function openIncomingRides(): Promise<number> {
  const { count } = await supabase.from('my_ride_requests').select('id', { count: 'exact', head: true })
    .eq('status', 'open').eq('outgoing', false);
  return count ?? 0;
}
