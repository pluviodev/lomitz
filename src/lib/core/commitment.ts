/** Verbindliche Anmeldung (M6): Freischaltung, Eckdaten, Dienste. */
import { formatDateTime } from './dates.ts';

export const RESERVE_HOURS = 7 * 24;

export type Opening = { state: 'unset' } | { state: 'soon' | 'open'; at: string };

export function openingOf(opensAt: string | null, now: Date): Opening {
  if (!opensAt) return { state: 'unset' };
  return { state: Date.parse(opensAt) <= now.getTime() ? 'open' : 'soon', at: opensAt };
}

/** Für Mails: „ab sofort“ / „ab 10.01.2027, 18:00 Uhr“ / Termin folgt. */
export function openingText(opensAt: string | null, now: Date): string {
  const o = openingOf(opensAt, now);
  if (o.state === 'unset') return 'den Termin gibt die Orga noch bekannt';
  return o.state === 'open' ? 'ab sofort' : `ab ${formatDateTime(o.at)} Uhr`;
}

/** Countdown bis zur Freischaltung: „noch 3 Tage“ / „noch 2 Std 14 Min“ / „noch 5 Min“. */
export function countdownText(at: string, now: Date): string {
  const min = Math.floor((Date.parse(at) - now.getTime()) / 60_000);
  if (min < 1) return 'gleich geht’s los';
  if (min >= 48 * 60) return `noch ${Math.floor(min / 1440)} Tage`;
  if (min >= 10 * 60) return `noch ${Math.floor(min / 60)} Std`;
  if (min >= 60) return `noch ${Math.floor(min / 60)} Std ${min % 60} Min`;
  return `noch ${min} Min`;
}

/** Tage vor Ort: Anreise bis Abreise (inklusive). */
export function stayDays(days: string[], arrival: string, departure: string): string[] {
  return days.filter((d) => d >= arrival && d <= departure);
}

/** days: Tage, an denen der Dienst gebraucht wird (null = alle Tage) */
export interface Duty { id: string; name: string; sort: number; days: string[] | null }

/** Dienste, die an diesem Tag angeboten werden. */
export function dutiesOn(duties: Duty[], day: string): Duty[] {
  return duties.filter((d) => d.days === null || d.days.includes(day));
}

export interface DetailsInput {
  arrival: string;
  departure: string;
  /** Tag → Dienst-ID, null = nichts, fehlt = noch nicht gewählt */
  choices: Record<string, string | null | undefined>;
  /** Mitfahrt: Auto (nimmt Leute mit), sucht Mitfahrt, kommt selbst */
  ride_mode: RideMode | null;
  ride_from: string;
  ride_seats: number | null;
}

export type RideMode = 'car' | 'seek' | 'self';
export const RIDE_LABEL: Record<RideMode, string> = {
  car: 'Ich fahre mit dem Auto und nehme Leute mit',
  seek: 'Ich suche eine Mitfahrgelegenheit',
  self: 'Ich komme selbst hin',
};

export function validateDetails(input: DetailsInput, days: string[], gameCount: number): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!days.includes(input.arrival)) errors.arrival = 'Bitte wähle deinen Anreisetag';
  if (!days.includes(input.departure)) errors.departure = 'Bitte wähle deinen Abreisetag';
  else if (!errors.arrival && input.departure < input.arrival) errors.departure = 'Die Abreise liegt vor der Anreise';
  if (!errors.arrival && !errors.departure) {
    for (const d of stayDays(days, input.arrival, input.departure)) {
      const c = input.choices[d];
      if (c === undefined) errors[`day:${d}`] = 'Bitte wähle einen Dienst oder „nichts“';
    }
  }
  if (!input.ride_mode) errors.ride = 'Wie kommst du hin?';
  else if (input.ride_mode !== 'self' && !input.ride_from.trim()) errors.ride = 'Von wo aus?';
  else if (input.ride_mode === 'car' && (input.ride_seats === null || input.ride_seats < 0 || input.ride_seats > 8)) errors.ride = 'Wie viele Plätze hast du frei (0–8)?';
  if (gameCount < 1) errors.games = 'Trag mindestens ein Spiel ein, das du auf jeden Fall mitbringst';
  return errors;
}
