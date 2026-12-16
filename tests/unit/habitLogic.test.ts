import { describe, expect, it } from 'vitest';
import {
  completionRate,
  computeStreaks,
  durationToInput,
  formatProgress,
  formatStopwatch,
  goalReached,
  heatLevel,
  isDayDone,
  isDueOn,
  parseAmount,
  parseDurationInput,
  weekStats,
  weeklyAverages,
  type ValueMap,
} from '../../src/features/habits/logic';
import { habit } from './helpers';

const vm = (obj: Record<string, number>): ValueMap => new Map(Object.entries(obj));

describe('teljesítés', () => {
  it('igen/nem, mennyiség célával, kerülendő', () => {
    expect(isDayDone(habit(), 1)).toBe(true);
    expect(isDayDone(habit(), 0)).toBe(false);
    const water = habit({ type: 'quantity', target: 2, step: 0.25, unit: 'l' });
    expect(isDayDone(water, 1.75)).toBe(false);
    expect(isDayDone(water, 2.5)).toBe(true); // a cél túlléphető
    const smoke = habit({ polarity: 'avoid', type: 'quantity' });
    expect(isDayDone(smoke, undefined)).toBe(true);
    expect(isDayDone(smoke, 3)).toBe(false);
  });

  it('heti célidőszak: a heti összeg számít', () => {
    const piano = habit({ type: 'duration', target: 150 * 60, targetPeriod: 'week' });
    const values = vm({ '2026-12-14': 60 * 60, '2026-12-15': 60 * 60 });
    const week = weekStats(piano, values, '2026-12-16');
    expect(week.sum).toBe(7200);
    expect(goalReached(piano, 0, week)).toBe(false);
    values.set('2026-12-16', 30 * 60);
    expect(goalReached(piano, 1800, weekStats(piano, values, '2026-12-16'))).toBe(true);
    expect(formatProgress(piano, 1800, 9000)).toBe('150 / 150 perc a héten');
  });
});

describe('ütemezés', () => {
  it('kiválasztott napok', () => {
    const h = habit({ schedule: { kind: 'days', days: [0, 2, 4] } }); // H, Sze, P
    const w = { count: 0, sum: 0 };
    expect(isDueOn(h, '2026-12-14', undefined, w)).toBe(true); // hétfő
    expect(isDueOn(h, '2026-12-15', undefined, w)).toBe(false); // kedd
  });

  it('heti N alkalom: a cél után eltűnik, kivéve ha aznap is megcsinálta', () => {
    const h = habit({ schedule: { kind: 'timesPerWeek', timesPerWeek: 2 } });
    const values = vm({ '2026-12-14': 1, '2026-12-15': 1 });
    const w = weekStats(h, values, '2026-12-16');
    expect(w.count).toBe(2);
    expect(isDueOn(h, '2026-12-16', undefined, w)).toBe(false);
    expect(isDueOn(h, '2026-12-15', 1, weekStats(h, values, '2026-12-15'))).toBe(true);
  });
});

describe('sorozatok', () => {
  it('napi: a mai, még nem teljesített nap nem szakítja meg', () => {
    const h = habit();
    const values = vm({ '2026-12-12': 1, '2026-12-13': 1, '2026-12-14': 0, '2026-12-15': 1 });
    expect(computeStreaks(h, values, '2026-12-16', '2026-12-10')).toMatchObject({ current: 1, longest: 2 });
    values.set('2026-12-16', 1);
    expect(computeStreaks(h, values, '2026-12-16', '2026-12-10').current).toBe(2);
  });

  it('ütemezett: csak az esedékes napok számítanak', () => {
    const h = habit({ schedule: { kind: 'days', days: [0, 2, 4] } }); // H, Sze, P
    // dec. 7 (H), 9 (Sze), 11 (P), 14 (H) mind kész; a közbülső napok nem számítanak
    const values = vm({ '2026-12-07': 1, '2026-12-09': 1, '2026-12-11': 1, '2026-12-14': 1 });
    expect(computeStreaks(h, values, '2026-12-15', '2026-12-07')).toMatchObject({ current: 4, longest: 4 });
  });

  it('kerülendő: az utolsó előfordulás óta eltelt napok', () => {
    const h = habit({ polarity: 'avoid' });
    const values = vm({ '2026-12-01': 1, '2026-12-04': 1, '2026-12-10': 0 });
    const s = computeStreaks(h, values, '2026-12-16', '2026-11-20');
    expect(s.lastOccurrence).toBe('2026-12-04');
    expect(s.current).toBe(12);
    expect(s.longest).toBe(12); // nov. 20 – nov. 30 = 11 nap, dec. 5–16 = 12
    expect(computeStreaks(h, new Map(), '2026-12-16', '2026-12-10').current).toBe(7);
  });

  it('heti N alkalom: hetekben', () => {
    const h = habit({ schedule: { kind: 'timesPerWeek', timesPerWeek: 2 } });
    const values = vm({ '2026-11-30': 1, '2026-12-02': 1, '2026-12-07': 1, '2026-12-08': 1, '2026-12-14': 1 });
    const s = computeStreaks(h, values, '2026-12-16', '2026-11-30');
    expect(s).toMatchObject({ unit: 'week', current: 2, longest: 2 });
  });
});

describe('teljesítési arány és hőtérkép', () => {
  it('a kezdet előtti napok és a folyamatban lévő mai nap nem számít', () => {
    const h = habit();
    const values = vm({ '2026-12-14': 1, '2026-12-15': 0 });
    expect(completionRate(h, values, '2026-12-16', '2026-12-14', 7)).toEqual({ done: 1, total: 2, rate: 0.5 });
  });

  it('hőtérkép-erősség a célhoz', () => {
    const water = habit({ type: 'quantity', target: 2 });
    expect(heatLevel(water, 0)).toBe(0);
    expect(heatLevel(water, 0.5)).toBe(1);
    expect(heatLevel(water, 1.5)).toBe(3);
    expect(heatLevel(water, 3)).toBe(4);
    expect(heatLevel(habit({ polarity: 'avoid' }), 1)).toBe(-1);
  });

  it('heti átlag', () => {
    const avg = weeklyAverages(vm({ '2026-12-14': 2, '2026-12-15': 4 }), '2026-12-16', '2026-12-14', 2);
    expect(avg).toEqual([
      { week: '2026-12-07', average: null },
      { week: '2026-12-14', average: 2 },
    ]);
  });
});

describe('bevitel', () => {
  it('idő: perc, óra:perc, tizedesvessző', () => {
    expect(parseDurationInput('45')).toBe(2700);
    expect(parseDurationInput('1:30')).toBe(5400);
    expect(parseDurationInput('1,5')).toBe(90);
    expect(parseDurationInput('1:75')).toBeNull();
    expect(parseDurationInput('abc')).toBeNull();
    expect(durationToInput(5400)).toBe('1:30');
    expect(formatStopwatch(3725)).toBe('1:02:05');
  });

  it('mennyiség: tizedesvessző', () => {
    expect(parseAmount('1,25')).toBe(1.25);
    expect(parseAmount('-1')).toBeNull();
  });
});
