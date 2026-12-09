import { describe, expect, it } from 'vitest';
import { checklistItems, groupSections, type InfoSection } from './sections.ts';

const s = (id: string, kind: InfoSection['kind'], sort: number): InfoSection =>
  ({ id, edition_id: 'e', kind, title: id, body_md: '', sort });

describe('groupSections', () => {
  it('nach Art getrennt, je Art nach sort', () => {
    const g = groupSections([s('h2', 'house', 2), s('f1', 'faq', 1), s('h1', 'house', 1), s('c', 'checklist', 0), s('f0', 'faq', 0)]);
    expect(g.faq.map((x) => x.id)).toEqual(['f0', 'f1']);
    expect(g.house.map((x) => x.id)).toEqual(['h1', 'h2']);
    expect(g.checklist.map((x) => x.id)).toEqual(['c']);
  });
});

describe('checklistItems', () => {
  it('Listenzeilen werden Haken, der Rest bleibt Text', () => {
    const r = checklistItems('Bitte vor der Abfahrt:\n- Betten machen\n* Licht aus\n\nDanke!');
    expect(r.items).toEqual(['Betten machen', 'Licht aus']);
    expect(r.rest).toBe('Bitte vor der Abfahrt:\n\nDanke!');
  });
  it('leer', () => expect(checklistItems('')).toEqual({ items: [], rest: '' }));
});
