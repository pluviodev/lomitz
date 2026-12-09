import { formatDayLabel } from './dates.ts';

export interface ScheduleItem {
  id: string; edition_id: string; day: string; time: string; title: string; description: string; sort: number;
}

export function groupSchedule(items: ScheduleItem[]): { day: string; label: string; items: ScheduleItem[] }[] {
  const sorted = [...items].sort((a, b) =>
    a.day.localeCompare(b.day) || a.sort - b.sort || a.time.localeCompare(b.time));
  const out: { day: string; label: string; items: ScheduleItem[] }[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last?.day === i.day) last.items.push(i);
    else out.push({ day: i.day, label: formatDayLabel(i.day), items: [i] });
  }
  return out;
}
