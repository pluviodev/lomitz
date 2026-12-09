import { describe, expect, it } from 'vitest';
import { escapeHtml, renderMarkdown } from './markdown.ts';

describe('escapeHtml', () => {
  it('maskiert Sonderzeichen', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('renderMarkdown', () => {
  it('Absätze und Zeilenumbrüche', () => {
    expect(renderMarkdown('Zeile 1\nZeile 2\n\nAbsatz 2')).toBe('<p>Zeile 1<br>Zeile 2</p>\n<p>Absatz 2</p>');
  });
  it('Überschrift auch direkt vor Text', () => {
    expect(renderMarkdown('## Anfahrt\nMit dem Zug')).toBe('<h3>Anfahrt</h3><p>Mit dem Zug</p>');
  });
  it('Listen mit - oder *', () => {
    expect(renderMarkdown('- Schlafsack\n* Spiele')).toBe('<ul><li>Schlafsack</li><li>Spiele</li></ul>');
  });
  it('fett und kursiv', () => {
    expect(renderMarkdown('**wichtig** und *leise*')).toBe('<p><strong>wichtig</strong> und <em>leise</em></p>');
  });
  it('Markdown-Link und nackte URL', () => {
    expect(renderMarkdown('[Karte](https://osm.org/x) oder https://bahn.de.'))
      .toBe('<p><a href="https://osm.org/x" target="_blank" rel="noopener">Karte</a> oder <a href="https://bahn.de" target="_blank" rel="noopener">https://bahn.de</a>.</p>');
  });
  it('mailto erlaubt, javascript nicht', () => {
    expect(renderMarkdown('[Mail](mailto:orga@x.de)')).toContain('href="mailto:orga@x.de"');
    expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('<a');
  });
  it('HTML wird nie durchgelassen', () => {
    expect(renderMarkdown('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });
  it('leer → leer, Windows-Zeilenenden', () => {
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown('a\r\n\r\nb')).toBe('<p>a</p>\n<p>b</p>');
  });
});
