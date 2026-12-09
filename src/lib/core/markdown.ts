const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

const link = (href: string, text: string) =>
  `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

/** Inline: Links zuerst als Platzhalter sichern, dann alles escapen, dann fett/kursiv. */
function inline(raw: string): string {
  const kept: string[] = [];
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
  let s = raw.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_m, t: string, u: string) => keep(link(u, t)));
  s = s.replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, (u) => keep(link(u, u)));
  s = escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]);
}

function block(lines: string[]): string {
  if (!lines.length) return '';
  const h = lines[0].match(/^#{1,6}\s+(.*)$/);
  if (h) return `<h3>${inline(h[1])}</h3>` + block(lines.slice(1));
  if (lines.every((l) => /^[-*]\s+/.test(l))) {
    return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  return `<p>${lines.map(inline).join('<br>')}</p>`;
}

/** Kleines, sicheres Markdown: Absätze, Überschriften (#), Listen (- / *), **fett**, *kursiv*, Links. */
export function renderMarkdown(md: string): string {
  return md.replace(/\r\n?/g, '\n').split(/\n{2,}/)
    .map((b) => b.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== ''))
    .filter((ls) => ls.length)
    .map(block)
    .join('\n');
}
