import type { EditionCore, RegCore } from './types.ts';

const berlin = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Kalendertag in Berliner Zeit, YYYY-MM-DD. */
export function berlinDate(iso: string): string {
  return berlin.format(new Date(iso));
}

export function hasPriority(r: RegCore, e: Pick<EditionCore, 'returning_deadline'>): boolean {
  return r.is_returning && e.returning_deadline !== null && berlinDate(r.registered_at) <= e.returning_deadline;
}

export function sortForAdmission<T extends RegCore>(regs: T[], e: Pick<EditionCore, 'returning_deadline'>): T[] {
  return regs
    .filter((r) => r.status !== 'cancelled')
    .sort((a, b) => {
      const pa = hasPriority(a, e) ? 0 : 1;
      const pb = hasPriority(b, e) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return Date.parse(a.registered_at) - Date.parse(b.registered_at);
    });
}

export function freeSeats(regs: RegCore[], e: Pick<EditionCore, 'capacity'>): number {
  return Math.max(0, e.capacity - regs.filter((r) => r.status === 'confirmed').length);
}

export function nextFromWaitlist<T extends RegCore>(
  regs: T[], e: Pick<EditionCore, 'capacity' | 'returning_deadline'>,
): T | null {
  if (freeSeats(regs, e) <= 0) return null;
  const sorted = sortForAdmission(regs, e);
  return sorted.find((r) => r.status === 'waitlist') ?? sorted.find((r) => r.status === 'registered') ?? null;
}
