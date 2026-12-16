import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/analysis/analyze';
import { buildDailyTable, type RawData } from '../../src/analysis/buildDailyTable';
import { generateSample, rng } from '../../src/analysis/sampleData';
import { resultSentence } from '../../src/analysis/sentences';
import { benjaminiHochberg, cohenD, mean, ranks, spearman, tTwoSidedP, terciles, variance, welchTest } from '../../src/analysis/stats';
import { baseFields } from '../../src/db/repo';
import type { JournalMetric, Tag } from '../../src/db/types';
import { addDays } from '../../src/lib/day';
import { habit, entry } from './helpers';

describe('statisztika ismert eredményekkel', () => {
  const a = [1, 2, 3, 4, 5];
  const b = [2, 4, 6, 8, 10];

  it('átlag, variancia, Cohen-féle d', () => {
    expect(mean(a)).toBe(3);
    expect(variance(a)).toBe(2.5);
    expect(variance(b)).toBe(10);
    // s_p = √((4·2,5 + 4·10) / 8) = 2,5 → d = (3 − 6) / 2,5
    expect(cohenD(a, b)).toBeCloseTo(-1.2, 10);
  });

  it('t-eloszlás: t = 2,228, df = 10 → p = 0,05', () => {
    expect(tTwoSidedP(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(tTwoSidedP(1.96, 100000)).toBeCloseTo(0.05, 3);
    expect(tTwoSidedP(0, 5)).toBeCloseTo(1, 10);
  });

  it('Welch-próba: t = −1,897, df = 5,882, p = 0,1075 (numerikus integrálással ellenőrizve)', () => {
    const w = welchTest(a, b);
    expect(w.t).toBeCloseTo(-1.8974, 3);
    expect(w.df).toBeCloseTo(5.882, 2);
    expect(w.p).toBeCloseTo(0.10753, 4);
  });

  it('Benjamini–Hochberg', () => {
    const q = benjaminiHochberg([0.01, 0.04, 0.03, 0.005]);
    expect(q.map((x) => Math.round(x * 1000) / 1000)).toEqual([0.02, 0.04, 0.04, 0.02]);
  });

  it('Spearman holtversennyel, terciliseken', () => {
    expect(ranks([5, 6, 7, 8, 7])).toEqual([1, 2, 3.5, 5, 3.5]);
    // Pearson a rangokon: 8 / √(10 · 9,5)
    expect(spearman([1, 2, 3, 4, 5], [5, 6, 7, 8, 7]).r).toBeCloseTo(8 / Math.sqrt(95), 10);
    expect(spearman([1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1]).r).toBeCloseTo(-1, 10);
    const t = terciles([1, 2, 3, 4, 5, 6], [10, 10, 20, 20, 30, 30]);
    expect(t.map((g) => g.mean)).toEqual([10, 20, 30]);
  });
});

const now = baseFields();
const metric = (name: string, kind: 'evening' | 'morning' = 'evening', invert = false): JournalMetric => ({
  ...baseFields(),
  name,
  kind,
  min: 1,
  max: 5,
  lowLabel: '',
  highLabel: '',
  invert,
  order: 0,
  archivedAt: null,
});
const METRICS = [
  metric('Hangulat'),
  metric('Energia'),
  metric('Fizikai állapot'),
  metric('Stressz', 'evening', true),
  metric('Fókusz'),
  metric('Elégedettség a nappal'),
  metric('Alvás minősége', 'morning'),
  metric('Energia ébredéskor', 'morning'),
];
const TAGS: Tag[] = ['Késő képernyőhasználat', 'Nagy munkanap', 'Fejfájás'].map((name) => ({ ...baseFields(), name, group: 'Testi', archivedAt: null }));
const TODAY = '2026-12-16';

function rawFrom(s: ReturnType<typeof generateSample>): RawData {
  return { ...s, journalMetrics: METRICS, tags: TAGS, dayBoundary: '04:00', today: TODAY };
}

describe('napi táblázat', () => {
  it('hiányzó igen/nem bejegyzés: 0 adatbeviteles esedékes napon, egyébként hiányzik', () => {
    const h = habit({ name: 'Edzés', createdAt: '2026-12-01T10:00:00.000Z' });
    const other = habit({ name: 'Víz', type: 'quantity', createdAt: '2026-12-01T10:00:00.000Z' });
    const raw: RawData = {
      habits: [h, other],
      habitEntries: [entry(h.id, '2026-12-10', 1), entry(other.id, '2026-12-11', 2)],
      journalEntries: [],
      journalMetrics: [],
      tags: [],
      healthDaily: [],
      todos: [],
      dayBoundary: '04:00',
      today: '2026-12-13',
    };
    const t = buildDailyTable(raw);
    expect(t.dates).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    // dec. 11.: volt adatbevitel (Víz), Edzés nincs → 0; dec. 12–13.: semmi → hiányzik, nem „nem csináltam”.
    expect(t.values[`habit:${h.id}`]).toEqual([1, 0, null, null]);
    expect(t.values['computed:weekend']).toEqual([0, 0, 1, 1]);
    void now;
  });
});

describe('elemzés szintetikus adaton', () => {
  it('megtalálja: alkohol előző nap → alacsonyabb energia, 1 napos késleltetéssel', () => {
    const raw = rawFrom(generateSample(120, TODAY, METRICS, TAGS, 7));
    const table = buildDailyTable(raw);
    const out = analyze(table);
    const energy = METRICS.find((m) => m.name === 'Energia')!;
    const f = out.findings.find((x) => x.best.antecedent === 'habit:sample-habit-alcohol' && x.best.outcome === `metric:${energy.id}`);
    expect(f).toBeDefined();
    expect(f!.best.lag).toBe(1);
    expect(f!.best.type).toBe('group');
    expect(f!.best.tier).toBe('strong');
    if (f!.best.type === 'group') expect(f!.best.diff).toBeLessThan(-0.5);
    const vars = new Map(out.variables.map((v) => [v.id, v]));
    const s = resultSentence(f!.best, vars);
    expect(s).toMatch(/^Azokon a napokon, amikor előző nap előfordult: Alkohol \(minta\), az energia átlagosan [\d,]+ ponttal alacsonyabb \([\d,]+ vs\. [\d,]+; \d+ vs\. \d+ nap\)\. Erős\.$/);
    // Edzés → aznapi hangulat is meglesz.
    const mood = METRICS.find((m) => m.name === 'Hangulat')!;
    const w = out.findings.find((x) => x.best.antecedent === 'habit:sample-habit-workout' && x.best.outcome === `metric:${mood.id}`);
    expect(w?.best.lag).toBe(0);
  });

  it('véletlen zajon nem jelez erős összefüggést', () => {
    for (const seed of [1, 2, 3]) {
      const r = rng(seed);
      const dates: string[] = [];
      for (let i = 120; i >= 1; i--) dates.push(addDays(TODAY, -i));
      const variables = [];
      const values: Record<string, (number | null)[]> = {};
      for (let k = 0; k < 6; k++) {
        variables.push({ id: `b${k}`, label: `B${k}`, kind: 'binary' as const, group: 'habit' as const, antecedent: true, outcome: false });
        values[`b${k}`] = dates.map(() => (r() < 0.4 ? 1 : 0));
      }
      for (let k = 0; k < 6; k++) {
        variables.push({ id: `o${k}`, label: `O${k}`, kind: 'numeric' as const, group: 'journal' as const, antecedent: false, outcome: true, unit: 'pont' });
        values[`o${k}`] = dates.map(() => (r() < 0.1 ? null : 1 + Math.floor(r() * 5)));
      }
      const out = analyze({ dates, variables, values });
      expect(out.findings.filter((f) => f.best.tier === 'strong')).toHaveLength(0);
      expect(out.findings.filter((f) => f.best.tier === 'medium')).toHaveLength(0);
    }
  });

  it('2 évnyi adaton gyors', () => {
    const raw = rawFrom(generateSample(730, TODAY, METRICS, TAGS, 3));
    const t0 = performance.now();
    analyze(buildDailyTable(raw));
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('fordított skála: magasabb stressz = rosszabb a mondatban', () => {
    const raw = rawFrom(generateSample(120, TODAY, METRICS, TAGS, 11));
    const out = analyze(buildDailyTable(raw));
    const stress = METRICS.find((m) => m.name === 'Stressz')!;
    const r = out.all.find((x) => x.type === 'group' && x.antecedent.startsWith('tag:') && x.outcome === `metric:${stress.id}` && x.lag === 0 && x.diff > 0.5);
    expect(r).toBeDefined();
    const vars = new Map(out.variables.map((v) => [v.id, v]));
    expect(resultSentence(r!, vars)).toMatch(/a stressz átlagosan [\d,]+ ponttal magasabb .* – ez rosszabb állapot\./);
  });
});
