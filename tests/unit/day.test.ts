import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDateString, logicalDate, parseHHmm, startOfWeek, weekdayIndex } from '../../src/lib/day';

describe('nap határa', () => {
  it('hajnali 4 előtt még az előző nap', () => {
    // 2026-12-16 02:30 Budapest = 01:30 UTC (téli idő, UTC+1)
    expect(logicalDate(new Date('2026-12-16T01:30:00Z'))).toBe('2026-12-15');
    expect(logicalDate(new Date('2026-12-16T03:00:00Z'))).toBe('2026-12-16'); // 04:00
    expect(logicalDate(new Date('2026-12-15T22:59:00Z'))).toBe('2026-12-15'); // 23:59
  });

  it('nyári időszámításban is Budapest szerint számol', () => {
    // 2026-07-01 03:30 Budapest = 01:30 UTC (UTC+2)
    expect(logicalDate(new Date('2026-07-01T01:30:00Z'))).toBe('2026-06-30');
    expect(logicalDate(new Date('2026-07-01T02:00:00Z'))).toBe('2026-07-01');
  });

  it('beállítható határ', () => {
    expect(logicalDate(new Date('2026-12-16T01:30:00Z'), '00:00')).toBe('2026-12-16');
    expect(logicalDate(new Date('2026-12-16T04:30:00Z'), '06:00')).toBe('2026-12-15');
  });

  it('dátumaritmetika hónap- és évhatáron', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // DST-váltás körül
    expect(weekdayIndex('2026-12-14')).toBe(0); // hétfő
    expect(weekdayIndex('2026-12-20')).toBe(6); // vasárnap
    expect(startOfWeek('2026-12-16')).toBe('2026-12-14');
  });

  it('formátum-ellenőrzés', () => {
    expect(parseHHmm('4:05')).toBe(245);
    expect(parseHHmm('24:00')).toBeNull();
    expect(isDateString('2026-02-30')).toBe(false);
    expect(isDateString('2026-02-28')).toBe(true);
  });
});

describe('óra:perc bevitel számbillentyűzetről', () => {
  it('a kettőspont magától kerül be', async () => {
    const { maskClock, parseClockInput } = await import('../../src/lib/day');
    expect(['7', '73', '730', '2315', '23:1', '23:15', '231599'].map(maskClock)).toEqual(['7', '73', '7:30', '23:15', '2:31', '23:15', '23:15']);
    expect(maskClock('7,5')).toBe('7,5');
    expect(parseClockInput('23')).toBe(23 * 60);
    expect(parseClockInput('6.45')).toBe(6 * 60 + 45);
    expect(parseClockInput('24:00')).toBeNull();
  });
});
