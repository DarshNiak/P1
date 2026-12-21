import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDate, formatMMDD, formatSpan, isValidISODate, isValidMMDD, makeISODate, relativeDays, weekday } from '../../src/core/dates';

describe('dates', () => {
  it('validates ISO dates', () => {
    expect(isValidISODate('2027-02-28')).toBe(true);
    expect(isValidISODate('2027-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2027-1-5')).toBe(false);
    expect(makeISODate(2027, 13, 1)).toBeNull();
  });
  it('adds days across months, years and DST changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(daysBetween('2026-12-21', '2027-01-04')).toBe(14);
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
  });
  it('knows weekdays and formats', () => {
    expect(weekday('2027-01-04')).toBe(1); // Monday
    expect(formatDate('2027-01-04', { weekday: true })).toBe('Mon 4 Jan 2027');
    expect(formatDate('2027-01-04', { year: false })).toBe('4 Jan');
    expect(relativeDays('2027-01-02', '2027-01-04')).toBe('2 days ago');
    expect(relativeDays('2027-01-05', '2027-01-04')).toBe('tomorrow');
  });
  it('handles birthdays as MM-DD and spans', () => {
    expect(isValidMMDD('02-29')).toBe(true);
    expect(isValidMMDD('13-01')).toBe(false);
    expect(formatMMDD('03-07')).toBe('7 March');
    expect(formatSpan('2025-10-15', '2027-01-20')).toBe('1 y 3 m');
    expect(formatSpan('2027-01-01', '2027-01-20')).toBe('less than a month');
  });
});
