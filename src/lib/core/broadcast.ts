import type { Answers } from './form.ts';
import type { RegStatus } from './types.ts';

export type Group = 'all' | 'confirmed' | 'waitlist' | 'unpaid' | 'cooking' | 'orga';
export const GROUPS: Group[] = ['all', 'confirmed', 'waitlist', 'unpaid', 'cooking', 'orga'];
export const GROUP_LABEL: Record<Group, string> = {
  all: 'Alle Angemeldeten',
  confirmed: 'Alle, die dabei sind',
  waitlist: 'Warteliste',
  unpaid: 'Dabei, aber noch nicht bezahlt',
  cooking: 'Kochhelfer',
  orga: 'Orga',
};

export interface RecipientRow {
  profile_id: string;
  status: RegStatus;
  paid: boolean;
  is_orga: boolean;
  answers: Answers;
  amount: number | null;
  profiles: { name: string; email: string; role: 'participant' | 'helper' | 'admin' };
}

const TEST: Record<Group, (r: RecipientRow) => boolean> = {
  all: () => true,
  confirmed: (r) => r.status === 'confirmed',
  waitlist: (r) => r.status === 'waitlist',
  unpaid: (r) => r.status === 'confirmed' && !r.paid,
  cooking: (r) => r.answers.cooking === true,
  orga: (r) => r.is_orga || r.profiles.role !== 'participant',
};

/** Empfänger einer Rundmail: nur nicht abgesagte Anmeldungen, gefiltert nach Gruppe. */
export function recipientsFor(group: Group, rows: RecipientRow[]): RecipientRow[] {
  return rows.filter((r) => r.status !== 'cancelled' && TEST[group](r));
}
