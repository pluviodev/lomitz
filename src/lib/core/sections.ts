export type SectionKind = 'faq' | 'house' | 'checklist';
export interface InfoSection { id: string; edition_id: string; kind: SectionKind; title: string; body_md: string; sort: number }

export const KIND_LABEL: Record<SectionKind, string> = { faq: 'FAQ-Frage', house: 'Haus-Info', checklist: 'Checkliste' };

export function groupSections(items: InfoSection[]): Record<SectionKind, InfoSection[]> {
  const by = (k: SectionKind) => items.filter((i) => i.kind === k).sort((a, b) => a.sort - b.sort);
  return { faq: by('faq'), house: by('house'), checklist: by('checklist') };
}

/** Zeilen mit „- “ oder „* “ werden abhakbare Punkte; alles andere bleibt als Text. */
export function checklistItems(md: string): { items: string[]; rest: string } {
  const items: string[] = [];
  const rest: string[] = [];
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    const m = line.match(/^\s*[-*]\s+(.*\S)\s*$/);
    if (m) items.push(m[1]);
    else rest.push(line);
  }
  return { items, rest: rest.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
