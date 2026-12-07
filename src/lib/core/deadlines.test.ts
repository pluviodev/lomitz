import { describe, expect, it } from 'vitest';
import { cancelFeeApplies } from './deadlines.ts';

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
