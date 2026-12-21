import { describe, expect, it } from 'vitest';
import { parseHolidayList, parseIcs } from '../../src/core/calc/holidayParse';

describe('parseHolidayList', () => {
  it('reads the common shapes', () => {
    const r = parseHolidayList([
      'Date\tDay\tHoliday',
      '2027-01-26 Republic Day',
      '15/08/2027, Independence Day',
      '02-Oct-2027\tSaturday\tGandhi Jayanti',
      'Monday 25.12.2027;Christmas',
      '1st May 2027 - Labour Day (optional)',
      'Nov 1, 2027 Kannada Rajyotsava RH',
      'not a holiday line',
    ].join('\n'));
    expect(r.holidays).toEqual([
      { date: '2027-01-26', name: 'Republic Day' },
      { date: '2027-05-01', name: 'Labour Day', optional: true },
      { date: '2027-08-15', name: 'Independence Day' },
      { date: '2027-10-02', name: 'Gandhi Jayanti' },
      { date: '2027-11-01', name: 'Kannada Rajyotsava', optional: true },
      { date: '2027-12-25', name: 'Christmas' },
    ]);
    expect(r.skipped).toEqual(['not a holiday line']);
  });
  it('respects month-first order and rejects impossible dates', () => {
    expect(parseHolidayList('07/04/2027 Independence Day', 'MDY').holidays[0].date).toBe('2027-07-04');
    expect(parseHolidayList('31/02/2027 Nope').skipped).toHaveLength(1);
  });
  it('keeps one holiday per date (last wins)', () => {
    expect(parseHolidayList('2027-01-01 A\n2027-01-01 B').holidays).toEqual([{ date: '2027-01-01', name: 'B' }]);
  });
});

describe('parseIcs', () => {
  it('reads all-day and multi-day events with folded lines and escapes', () => {
    const ics = [
      'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20270126', 'DTEND;VALUE=DATE:20270127', 'SUMMARY:Republic Day', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20271231', 'DTEND;VALUE=DATE:20280102', 'SUMMARY:Year end\\, office', '  closed', 'END:VEVENT',
      'BEGIN:VEVENT', 'DTSTART:20270815T000000Z', 'SUMMARY:Independence Day', 'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(parseIcs(ics).holidays).toEqual([
      { date: '2027-01-26', name: 'Republic Day' },
      { date: '2027-08-15', name: 'Independence Day' },
      { date: '2027-12-31', name: 'Year end office closed' },
      { date: '2028-01-01', name: 'Year end office closed' },
    ]);
  });
});
