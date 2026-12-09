import type { EditionCore } from './types.ts';
import { berlinDate } from './admission.ts';
import { addDays } from './dates.ts';

/** Spec: Absage NACH dem Stichtag ohne Ersatzperson → Kostenbeteiligung. */
export function cancelFeeApplies(now: Date, e: Pick<EditionCore, 'cancel_fee_after'>): boolean {
  return e.cancel_fee_after !== null && berlinDate(now.toISOString()) > e.cancel_fee_after;
}

/** Erinnerung fällig: noch nicht verschickt, ab X Tagen vor Start, spätestens am Vortag. X = 0 → aus. */
export function reminderDue(
  today: string, e: { starts_on: string; reminder_days_before: number; reminder_sent_at: string | null },
): boolean {
  if (e.reminder_sent_at || e.reminder_days_before <= 0) return false;
  return today >= addDays(e.starts_on, -e.reminder_days_before) && today < e.starts_on;
}

/** Restgeld-Wahl erst nach dem letzten Tag. */
export function leftoverOpen(now: Date, e: { ends_on: string }): boolean {
  return berlinDate(now.toISOString()) > e.ends_on;
}
