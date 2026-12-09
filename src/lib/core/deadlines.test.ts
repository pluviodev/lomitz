import { describe, expect, it } from 'vitest';
import { cancelFeeApplies, leftoverOpen, reminderDue } from './deadlines.ts';

const e = { cancel_fee_after: '2027-03-01' };

describe('cancelFeeApplies', () => {
  it('am Stichtag noch nicht, ab dem Folgetag (Berliner Zeit) ja', () => {
    expect(cancelFeeApplies(new Date('2027-03-01T22:59:00Z'), e)).toBe(false);
    expect(cancelFeeApplies(new Date('2027-03-01T23:00:00Z'), e)).toBe(true);
  });
  it('kein Stichtag → nie', () => {
    expect(cancelFeeApplies(new Date('2030-01-01T00:00:00Z'), { cancel_fee_after: null })).toBe(false);
  });
});

describe('reminderDue', () => {
  const e = { starts_on: '2027-03-11', reminder_days_before: 7, reminder_sent_at: null };
  it('ab X Tagen vorher bis zum Vortag', () => {
    expect(reminderDue('2027-03-03', e)).toBe(false);
    expect(reminderDue('2027-03-04', e)).toBe(true);
    expect(reminderDue('2027-03-10', e)).toBe(true);
    expect(reminderDue('2027-03-11', e)).toBe(false);
  });
  it('nur einmal', () => {
    expect(reminderDue('2027-03-05', { ...e, reminder_sent_at: '2027-03-04T08:00:00Z' })).toBe(false);
  });
  it('0 Tage = aus', () => {
    expect(reminderDue('2027-03-10', { ...e, reminder_days_before: 0 })).toBe(false);
  });
});

describe('leftoverOpen', () => {
  it('erst nach dem letzten Tag (Berliner Zeit)', () => {
    expect(leftoverOpen(new Date('2027-03-14T21:00:00Z'), { ends_on: '2027-03-14' })).toBe(false);
    expect(leftoverOpen(new Date('2027-03-14T23:30:00Z'), { ends_on: '2027-03-14' })).toBe(true);
  });
});
