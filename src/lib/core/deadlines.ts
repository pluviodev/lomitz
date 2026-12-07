import type { EditionCore } from './types.ts';
import { berlinDate } from './admission.ts';

/** Spec: Absage NACH dem Stichtag ohne Ersatzperson → Kostenbeteiligung. */
export function cancelFeeApplies(now: Date, e: Pick<EditionCore, 'cancel_fee_after'>): boolean {
  return e.cancel_fee_after !== null && berlinDate(now.toISOString()) > e.cancel_fee_after;
}
