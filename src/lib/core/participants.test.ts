import { describe, expect, it } from 'vitest';
import { answerText, exportTable, filterRows, toCsv, type ListFilter, type OrgaRow } from './participants.ts';
import { buildQuestions } from './form.ts';

const row = (name: string, o: Partial<OrgaRow> = {}): OrgaRow => ({
  id: name, profile_id: `p-${name}`, status: 'confirmed', is_orga: false, is_returning: false,
  registered_at: '2027-01-01T10:00:00Z', price_category: 'regular', amount: null, paid: false, paid_at: null,
  answers: {}, leftover_choice: null, profiles: { name, email: `${name.toLowerCase()}@x.de` }, ...o,
});
const all: ListFilter = { status: 'all', paid: 'all', cooking: false, children: false };
const e = { price_regular: 80, price_reduced: 60 };

describe('filterRows', () => {
  const rows = [
    row('Tobi', { paid: true, answers: { cooking: true } }),
    row('Anna', { status: 'cancelled' }),
    row('Mara', { status: 'waitlist', answers: { children: '2' } }),
    row('Kai', { answers: { children: 'keins' } }),
  ];
  it('alle, nach Name sortiert', () => {
    expect(filterRows(rows, all).map((r) => r.id)).toEqual(['Anna', 'Kai', 'Mara', 'Tobi']);
  });
  it('active = ohne Abgesagte', () => {
    expect(filterRows(rows, { ...all, status: 'active' }).map((r) => r.id)).toEqual(['Kai', 'Mara', 'Tobi']);
  });
  it('Status, bezahlt, Kochhilfe, Kinder', () => {
    expect(filterRows(rows, { ...all, status: 'waitlist' }).map((r) => r.id)).toEqual(['Mara']);
    expect(filterRows(rows, { ...all, paid: 'yes' }).map((r) => r.id)).toEqual(['Tobi']);
    expect(filterRows(rows, { ...all, paid: 'no' }).map((r) => r.id)).toEqual(['Anna', 'Kai', 'Mara']);
    expect(filterRows(rows, { ...all, cooking: true }).map((r) => r.id)).toEqual(['Tobi']);
    expect(filterRows(rows, { ...all, children: true }).map((r) => r.id)).toEqual(['Mara']);
  });
});

describe('answerText', () => {
  const [cooking, children] = buildQuestions(
    { fixed: { cooking: true, children: true, reduced: false, notes: false }, custom: [] },
    { price_reduced: null, reduced_label: '' });
  it('ja/nein, Text, leer', () => {
    expect(answerText(cooking, true)).toBe('ja');
    expect(answerText(cooking, false)).toBe('nein');
    expect(answerText(cooking, undefined)).toBe('nein');
    expect(answerText(children, '2')).toBe('2');
    expect(answerText(children, undefined)).toBe('');
  });
});

describe('exportTable', () => {
  it('Kopfzeile + Zeilen mit Antworten', () => {
    const qs = buildQuestions({ fixed: { cooking: true, children: true, reduced: false, notes: true }, custom: [] },
      { price_reduced: null, reduced_label: '' });
    const t = exportTable([
      row('Mara', { is_returning: true, paid: true, leftover_choice: 'donate', answers: { cooking: true, children: '1', notes: 'vegan' },
        arrival_day: '2027-03-11', departure_day: '2027-03-14', duties_text: 'Fr: Kochen', games_text: 'Cascadia', ride_mode: 'car', ride_from: 'Hamburg', ride_seats: 3 }),
      row('Lu', { is_orga: true, price_category: 'reduced', amount: 62.5 }),
    ], qs, e);
    expect(t[0]).toEqual(['Name', 'Mail', 'Status', 'Gruppe', 'Betrag', 'Bezahlt', 'Restgeld', 'Anreise', 'Abreise', 'Mitfahrt', 'Dienste', 'Spiele',
      'Ich helfe beim Kochen mit', 'Kinder, die mitkommen', 'Anmerkungen (z. B. Unverträglichkeiten)']);
    expect(t[1]).toEqual(['Mara', 'mara@x.de', 'Dabei', 'Stammgast', '80', 'ja', 'spenden',
      'Donnerstag, 11. März', 'Sonntag, 14. März', 'Auto ab Hamburg (3 Plätze)', 'Fr: Kochen', 'Cascadia', 'ja', '1', 'vegan']);
    expect(t[2]).toEqual(['Lu', 'lu@x.de', 'Dabei', 'Orga', '62,5', 'nein', '', '', '', '', '', '', 'nein', '', '']);
  });
});

describe('toCsv', () => {
  it('Semikolon, Quoting, BOM, CRLF', () => {
    expect(toCsv([['a', 'b;c'], ['x"y', 'z\nw']])).toBe('\uFEFFa;"b;c"\r\n"x""y";"z\nw"');
  });
});
