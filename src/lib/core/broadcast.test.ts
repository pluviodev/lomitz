import { describe, expect, it } from 'vitest';
import { GROUPS, recipientsFor, type RecipientRow } from './broadcast.ts';

const r = (id: string, o: Partial<RecipientRow> = {}): RecipientRow => ({
  profile_id: id, status: 'confirmed', paid: false, is_orga: false, answers: {}, amount: null,
  profiles: { name: id, email: `${id}@x.de`, role: 'participant' }, ...o,
});
const rows = [
  r('dabei-bezahlt', { paid: true }),
  r('dabei-offen', { answers: { cooking: true } }),
  r('warte', { status: 'waitlist' }),
  r('neu', { status: 'registered' }),
  r('weg', { status: 'cancelled', answers: { cooking: true } }),
  r('lukas', { is_orga: true, paid: true }),
  r('helferin', { status: 'registered', profiles: { name: 'h', email: 'h@x.de', role: 'helper' } }),
];
const ids = (g: Parameters<typeof recipientsFor>[0]) => recipientsFor(g, rows).map((x) => x.profile_id);

describe('recipientsFor', () => {
  it('Abgesagte bekommen nie etwas', () => {
    for (const g of GROUPS) expect(ids(g)).not.toContain('weg');
  });
  it('alle Angemeldeten', () => {
    expect(ids('all')).toEqual(['dabei-bezahlt', 'dabei-offen', 'warte', 'neu', 'lukas', 'helferin']);
  });
  it('dabei / Warteliste / unbezahlt', () => {
    expect(ids('confirmed')).toEqual(['dabei-bezahlt', 'dabei-offen', 'lukas']);
    expect(ids('waitlist')).toEqual(['warte']);
    expect(ids('unpaid')).toEqual(['dabei-offen']);
  });
  it('Kochhelfer und Orga', () => {
    expect(ids('cooking')).toEqual(['dabei-offen']);
    expect(ids('orga')).toEqual(['lukas', 'helferin']);
  });
});
