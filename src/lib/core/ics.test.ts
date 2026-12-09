import { describe, expect, it } from 'vitest';
import { buildIcs } from './ics.ts';
import type { ScheduleItem } from './schedule.ts';

const e = { slug: '2027', title: 'Lomitz 2027', starts_on: '2027-03-11', ends_on: '2027-03-14', location: 'LOMIZIL', address: 'Lomitz, Wendland' };
const item = (id: string, day: string, time: string, title: string): ScheduleItem =>
  ({ id, edition_id: 'e', day, time, title, description: '', sort: 0 });
const ics = buildIcs(e, [item('a', '2027-03-11', '18:00', 'Abendessen; mit Suppe'), item('b', '2027-03-12', 'nachmittags', 'Turnier'), item('c', '2027-03-13', '23.30', 'Nachtspiel')], '20261209T100000Z');
const lines = ics.split('\r\n');

describe('buildIcs', () => {
  it('Rahmen, CRLF', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('Ganztags-Termin fürs Wochenende, Ende exklusiv', () => {
    expect(lines).toContain('UID:lomitz-2027@pluviodev.github.io');
    expect(lines).toContain('DTSTART;VALUE=DATE:20270311');
    expect(lines).toContain('DTEND;VALUE=DATE:20270315');
    expect(lines).toContain('SUMMARY:Lomitz 2027');
    expect(lines).toContain('LOCATION:LOMIZIL\\, Lomitz\\, Wendland');
    expect(lines).toContain('DTSTAMP:20261209T100000Z');
  });
  it('Ablaufpunkte mit Uhrzeit als 1-Stunden-Termin, Sonderzeichen maskiert', () => {
    expect(lines).toContain('DTSTART:20270311T180000');
    expect(lines).toContain('DTEND:20270311T190000');
    expect(lines).toContain('SUMMARY:Abendessen\\; mit Suppe');
    expect(lines).toContain('DTSTART:20270313T233000');
    expect(lines).toContain('DTEND:20270314T003000');
  });
  it('Punkte ohne Uhrzeit kommen nicht als eigener Termin', () => {
    expect(ics).not.toContain('Turnier');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
  });
});
