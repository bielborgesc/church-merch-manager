import { describe, expect, it } from 'vitest';
import { BUSINESS_TIME_ZONE, dateIn, instantIn, isIsoDate } from './calendar.js';

describe('isIsoDate', () => {
  it.each(['2027-01-31', '2028-02-29'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(['2027-02-29', '2027-13-01', '27-01-01', '2027-1-1', '2027-01-01T00:00', ''])('rejects %s', (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe('dateIn', () => {
  it('uses the day in São Paulo, not in UTC', () => {
    // 01:30 UTC is still the previous evening in Brazil.
    expect(dateIn(BUSINESS_TIME_ZONE, new Date('2027-05-10T01:30:00Z'))).toBe('2027-05-09');
  });
});

describe('instantIn', () => {
  it('writes the instant with the São Paulo offset', () => {
    expect(instantIn(BUSINESS_TIME_ZONE, new Date('2027-03-02T22:41:00.250Z'))).toBe('2027-03-02T19:41:00-03:00');
  });
});
