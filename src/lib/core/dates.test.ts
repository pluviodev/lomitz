import { describe, expect, it } from 'vitest';
import { formatDateRange } from './dates';

describe('formatDateRange', () => {
  it('gleicher Monat', () => {
    expect(formatDateRange('2027-03-11', '2027-03-14')).toBe('11.–14. März 2027');
  });
  it('Monatswechsel', () => {
    expect(formatDateRange('2027-02-26', '2027-03-01')).toBe('26. Februar – 1. März 2027');
  });
  it('Jahreswechsel', () => {
    expect(formatDateRange('2026-12-30', '2027-01-02')).toBe('30. Dezember 2026 – 2. Januar 2027');
  });
  it('ein Tag', () => {
    expect(formatDateRange('2027-03-11', '2027-03-11')).toBe('11. März 2027');
  });
});
