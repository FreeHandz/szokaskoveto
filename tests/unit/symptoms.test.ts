import { beforeEach, describe, expect, it } from 'vitest';
import { analyze } from '../../src/analysis/analyze';
import { buildDailyTable, type RawData } from '../../src/analysis/buildDailyTable';
import { resultSentence } from '../../src/analysis/sentences';
import type { AppDB } from '../../src/db/db';
import { addEvent, addFeeling, removeFeeling } from '../../src/db/journal';
import { feelingDayStats, symptomKeys } from '../../src/db/symptoms';
import type { DayEvent, FeelingLog, JournalEntry } from '../../src/db/types';
import { addDays } from '../../src/lib/day';
import { freshDb } from './helpers';

const j = (date: string, names: string[], feelings: FeelingLog[] = []): JournalEntry =>
  ({
    id: date,
    date,
    kind: 'evening',
    ratings: {},
    tagIds: [],
    text: 'nap',
    bedTime: null,
    wakeTime: null,
    events: names.map((name, i): DayEvent => ({ id: `${date}-${i}`, name, time: null })),
    feelings,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  }) as JournalEntry;

const raw = (journalEntries: JournalEntry[], today: string, symptoms?: string[]): RawData => ({
  habits: [],
  habitEntries: [],
  journalEntries,
  journalMetrics: [],
  tags: [],
  healthDaily: [],
  todos: [],
  dayBoundary: '04:00',
  today,
  dayOffs: {},
  symptoms,
});

describe('tünetek és érzések mentése', () => {
  let db: AppDB;
  beforeEach(async () => {
    db = await freshDb();
  });

  it('tünet erősséggel, érzés felvétele és törlése', async () => {
    await addEvent('2026-12-17', 'Reflux', '08:10', 'kávé után', 4);
    const id = await addFeeling('2026-12-17', 'fáradt', 3, '14:00');
    await addFeeling('2026-12-17', 'nyugodt', 2, '09:00');
    let e = (await db.journalEntries.where('[date+kind]').equals(['2026-12-17', 'evening']).first())!;
    expect(e.events![0]).toMatchObject({ name: 'Reflux', intensity: 4, note: 'kávé után' });
    expect(e.feelings!.map((f) => f.name)).toEqual(['nyugodt', 'fáradt']);
    await removeFeeling('2026-12-17', id);
    e = (await db.journalEntries.where('[date+kind]').equals(['2026-12-17', 'evening']).first())!;
    expect(e.feelings!.map((f) => f.name)).toEqual(['nyugodt']);
  });
});

describe('tünetek az elemzésben', () => {
  it('az alapértelmezett lista kis- és nagybetűtől függetlenül egyezik', () => {
    expect(symptomKeys(undefined).has('reflux')).toBe(true);
    expect(symptomKeys(['Fejfájás']).has('reflux')).toBe(false);
  });

  it('a tünet eredmény is, a sima esemény csak előzmény', () => {
    const t = buildDailyTable(raw([j('2026-12-01', ['reflux', 'Koncert']), j('2026-12-02', [])], '2026-12-02'));
    expect(t.variables.find((v) => v.id === 'event:reflux')).toMatchObject({ antecedent: true, outcome: true, invert: true, symptom: true });
    expect(t.variables.find((v) => v.id === 'event:koncert')).toMatchObject({ antecedent: true, outcome: false });
  });

  it('megtalálja: alkohol → másnap reflux, érthető mondattal', () => {
    const start = '2026-10-01';
    const entries: JournalEntry[] = [];
    for (let i = 0; i < 60; i++) {
      const d = addDays(start, i);
      const names: string[] = [];
      if (i % 3 === 0) names.push('Alkohol');
      if ((i % 3 === 1 && i % 9 !== 7) || i % 11 === 5) names.push('Reflux');
      entries.push(j(d, names));
    }
    const out = analyze(buildDailyTable(raw(entries, addDays(start, 59))));
    const f = out.findings.find((x) => x.best.antecedent === 'event:alkohol' && x.best.outcome === 'event:reflux');
    expect(f).toBeDefined();
    expect(f!.best.lag).toBe(1);
    const vars = new Map(out.variables.map((v) => [v.id, v]));
    const s = resultSentence(f!.best, vars, false);
    expect(s).toMatch(/^Azokon a napokon, amikor esemény volt: Alkohol, másnap „Reflux” a napok \d+%-ában fordult elő, a többi napon \d+%-ában/);
  });
});

describe('napközbeni érzések', () => {
  const f = (name: string, intensity: number): FeelingLog => ({ id: name, name, intensity, time: null });

  it('mérleg: pozitív +, negatív −, átlag; negatívak száma', () => {
    expect(feelingDayStats([f('nyugodt', 4), f('fáradt', 2), f('ideges', 3)])).toEqual({ balance: -0.33, negative: 2 });
    expect(feelingDayStats([])).toBeNull();
  });

  it('érzés nélküli napon hiányzik az érték', () => {
    const t = buildDailyTable(raw([j('2026-12-01', [], [f('vidám', 5)]), j('2026-12-02', [])], '2026-12-02'));
    expect(t.values['computed:feelingBalance']).toEqual([5, null]);
    expect(t.values['computed:negFeelings']).toEqual([0, null]);
  });
});
