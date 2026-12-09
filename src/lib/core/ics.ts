import { addDays } from './dates.ts';
import type { ScheduleItem } from './schedule.ts';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (iso: string) => iso.replace(/-/g, '');

/** Zeile auf 75 Zeichen falten (Fortsetzung beginnt mit Leerzeichen). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 75) { out.push(rest.slice(0, 75)); rest = ' ' + rest.slice(75); }
  out.push(rest);
  return out.join('\r\n');
}

function localStamp(day: string, minutes: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + minutes * 60_000).toISOString();
  return `${t.slice(0, 4)}${t.slice(5, 7)}${t.slice(8, 10)}T${t.slice(11, 13)}${t.slice(14, 16)}00`;
}

export function buildIcs(
  e: { slug: string; title: string; starts_on: string; ends_on: string; location: string; address: string },
  items: ScheduleItem[], stamp: string,
): string {
  const where = [e.location, e.address].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lomitz//Portal//DE', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:lomitz-${e.slug}@pluviodev.github.io`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(e.starts_on)}`, `DTEND;VALUE=DATE:${ymd(addDays(e.ends_on, 1))}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(where)}`, 'END:VEVENT',
  ];
  for (const i of items) {
    const t = i.time.trim().match(/^(\d{1,2})[:.](\d{2})/);
    if (!t) continue;
    const start = Number(t[1]) * 60 + Number(t[2]);
    lines.push(
      'BEGIN:VEVENT', `UID:lomitz-${e.slug}-${i.id}@pluviodev.github.io`, `DTSTAMP:${stamp}`,
      `DTSTART:${localStamp(i.day, start)}`, `DTEND:${localStamp(i.day, start + 60)}`,
      `SUMMARY:${esc(i.title)}`, `LOCATION:${esc(where)}`,
      ...(i.description.trim() ? [`DESCRIPTION:${esc(i.description.trim())}`] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
