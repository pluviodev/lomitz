const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
  'August', 'September', 'Oktober', 'November', 'Dezember'];

function parts(iso: string): { d: number; m: number; y: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { d, m, y };
}

/** "11.–14. März 2027" – ISO-Datumsstrings, ohne Zeitzonen-Umrechnung. */
export function formatDateRange(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  if (start === end) return `${a.d}. ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}.–${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.y === b.y) return `${a.d}. ${MONTHS[a.m - 1]} – ${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
  return `${a.d}. ${MONTHS[a.m - 1]} ${a.y} – ${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
}

const dateTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** "10.01.2027, 13:00" in Berliner Zeit. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** "Donnerstag, 11. März" – rechnet in UTC, damit keine Zeitzone den Tag verschiebt. */
export function formatDayLabel(iso: string): string {
  const { d, m, y } = parts(iso);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d}. ${MONTHS[m - 1]}`;
}

/** Alle Tage von start bis end (inklusive), höchstens 31. */
export function daysOf(start: string, end: string): string[] {
  const { d, m, y } = parts(start);
  const out: string[] = [];
  for (let t = Date.UTC(y, m - 1, d); out.length < 31; t += 86_400_000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    out.push(iso);
    if (iso >= end) break;
  }
  return out;
}

export function addDays(iso: string, n: number): string {
  const { d, m, y } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10);
}
