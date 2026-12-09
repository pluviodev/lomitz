import { describe, expect, it } from 'vitest';
import { groupSchedule, type ScheduleItem } from './schedule.ts';

const item = (id: string, day: string, sort: number, time = ''): ScheduleItem =>
  ({ id, edition_id: 'e', day, time, title: id, description: '', sort });

describe('groupSchedule', () => {
  it('nach Tag gruppiert, innerhalb nach sort', () => {
    const g = groupSchedule([item('c', '2027-03-12', 0), item('b', '2027-03-11', 2), item('a', '2027-03-11', 1)]);
    expect(g.map((d) => d.label)).toEqual(['Donnerstag, 11. März', 'Freitag, 12. März']);
    expect(g[0].items.map((i) => i.id)).toEqual(['a', 'b']);
  });
  it('gleiche sort → nach Uhrzeit', () => {
    const g = groupSchedule([item('spät', '2027-03-11', 0, '19:00'), item('früh', '2027-03-11', 0, '09:00')]);
    expect(g[0].items.map((i) => i.id)).toEqual(['früh', 'spät']);
  });
  it('leer → leer', () => expect(groupSchedule([])).toEqual([]));
});
