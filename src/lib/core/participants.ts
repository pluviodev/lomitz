import type { Answers, Question } from './form.ts';
import type { EditionCore, PriceCategory, RegCore, RegStatus } from './types.ts';
import { STATUS_ADMIN } from './types.ts';
import { amountFor } from './money.ts';
import { formatDayLabel } from './dates.ts';

/** „Freitag, 12. März“ */
export const dayText = (d: string | null | undefined) => (d ? formatDayLabel(d) : '');

export interface OrgaRow extends RegCore {
  profile_id: string;
  price_category: PriceCategory;
  amount: number | null;
  paid: boolean;
  paid_at: string | null;
  answers: Answers;
  leftover_choice: 'refund' | 'donate' | null;
  profiles: { name: string; email: string };
  arrival_day?: string | null;
  departure_day?: string | null;
  /** von der Seite ergänzt: „Fr: Kochen, Sa: nichts“ und mitgebrachte Spiele */
  duties_text?: string;
  ride_mode?: 'car' | 'seek' | 'self' | null;
  ride_from?: string;
  ride_seats?: number | null;
  games_text?: string;
}

export interface ListFilter {
  status: 'active' | 'all' | RegStatus;
  paid: 'all' | 'yes' | 'no';
  cooking: boolean;
  children: boolean;
}

export function filterRows(rows: OrgaRow[], f: ListFilter): OrgaRow[] {
  return rows
    .filter((r) => f.status === 'all' || (f.status === 'active' ? r.status !== 'cancelled' : r.status === f.status))
    .filter((r) => f.paid === 'all' || r.paid === (f.paid === 'yes'))
    .filter((r) => !f.cooking || r.answers.cooking === true)
    .filter((r) => !f.children || (typeof r.answers.children === 'string' && r.answers.children !== 'keins'))
    .sort((a, b) => a.profiles.name.localeCompare(b.profiles.name, 'de'));
}

export function answerText(q: Question, v: string | boolean | undefined): string {
  if (q.type === 'bool') return v === true ? 'ja' : 'nein';
  return typeof v === 'string' ? v : '';
}

export function rowAmount(r: OrgaRow, e: Pick<EditionCore, 'price_regular' | 'price_reduced'>): number {
  return Number(r.amount ?? amountFor(r.price_category, e));
}

const LEFTOVER = { refund: 'zurück', donate: 'spenden' } as const;

const group = (r: OrgaRow) => (r.is_orga ? 'Orga' : r.is_returning ? 'Stammgast' : '');

/** „Auto ab Hamburg (3 Plätze)“ / „sucht ab Berlin“ / „selbst“ */
export function rideText(r: Pick<OrgaRow, 'ride_mode' | 'ride_from' | 'ride_seats'>): string {
  if (r.ride_mode === 'car') return `Auto ab ${r.ride_from} (${r.ride_seats ?? 0} Plätze)`;
  if (r.ride_mode === 'seek') return `sucht ab ${r.ride_from}`;
  return r.ride_mode === 'self' ? 'selbst' : '';
}

export function exportTable(
  rows: OrgaRow[], qs: Question[], e: Pick<EditionCore, 'price_regular' | 'price_reduced'>,
): string[][] {
  return [
    ['Name', 'Mail', 'Status', 'Gruppe', 'Betrag', 'Bezahlt', 'Restgeld', 'Anreise', 'Abreise', 'Mitfahrt', 'Dienste', 'Spiele', ...qs.map((q) => q.label)],
    ...rows.map((r) => [
      r.profiles.name, r.profiles.email, STATUS_ADMIN[r.status], group(r),
      String(rowAmount(r, e)).replace('.', ','), r.paid ? 'ja' : 'nein', r.leftover_choice ? LEFTOVER[r.leftover_choice] : '',
      dayText(r.arrival_day), dayText(r.departure_day), rideText(r), r.duties_text ?? '', r.games_text ?? '',
      ...qs.map((q) => answerText(q, r.answers[q.key])),
    ]),
  ];
}

const cell = (s: string) => (/[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV für Excel: Semikolon, CRLF, UTF-8-BOM. */
export function toCsv(table: string[][]): string {
  return '\uFEFF' + table.map((r) => r.map(cell).join(';')).join('\r\n');
}
