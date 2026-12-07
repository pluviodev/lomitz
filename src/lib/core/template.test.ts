import { describe, expect, it } from 'vitest';
import { renderTemplate } from './template.ts';

describe('renderTemplate', () => {
  it('ersetzt bekannte Platzhalter, auch mehrfach', () => {
    expect(renderTemplate('Moin {name}, {name}!', { name: 'Mara' })).toBe('Moin Mara, Mara!');
  });
  it('lässt unbekannte stehen', () => {
    expect(renderTemplate('{name} {foo}', { name: 'A' })).toBe('A {foo}');
  });
});
