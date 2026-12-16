// Összefüggések keresése a napi táblázatban (SPEC.md → Elemzés, 2–4. pont).
import { weekdayIndex } from '../lib/day';
import type { DailyTable, VariableDef } from './buildDailyTable';
import { benjaminiHochberg, cohenD, mean, spearman, terciles, welchTest } from './stats';

export type Tier = 'strong' | 'medium' | 'watch' | 'none';
export const TIER_LABELS: Record<Exclude<Tier, 'none'>, string> = { strong: 'Erős', medium: 'Közepes', watch: 'Érdemes figyelni' };
const TIER_RANK: Record<Tier, number> = { strong: 3, medium: 2, watch: 1, none: 0 };

export interface Thresholds {
  strongMinN: number;
  strongD: number;
  strongR: number;
  strongP: number;
  mediumMinN: number;
  mediumD: number;
  mediumR: number;
  mediumP: number;
  watchMinN: number;
  watchD: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  strongMinN: 15,
  strongD: 0.8,
  strongR: 0.5,
  strongP: 0.05,
  mediumMinN: 10,
  mediumD: 0.5,
  mediumR: 0.3,
  mediumP: 0.1,
  watchMinN: 7,
  watchD: 0.5,
};

export const LAGS = [0, 1, 2] as const;
export type Lag = (typeof LAGS)[number];

interface BaseResult {
  key: string;
  antecedent: string;
  outcome: string;
  lag: Lag;
  p: number;
  q: number;
  tier: Tier;
}

export interface GroupResult extends BaseResult {
  type: 'group';
  n1: number;
  n0: number;
  mean1: number;
  mean0: number;
  diff: number;
  d: number;
  /** Hétköznap / hétvége bontás: különbség és elemszámok. */
  weekday: { diff: number | null; n1: number; n0: number };
  weekend: { diff: number | null; n1: number; n0: number };
  weekendWarning: boolean;
  /** A részletes nézet pontdiagramjához. */
  values1: number[];
  values0: number[];
}

export interface CorrResult extends BaseResult {
  type: 'corr';
  r: number;
  n: number;
  terciles: Array<{ from: number; to: number; mean: number; n: number }>;
  points: Array<[number, number]>;
}

export type Result = GroupResult | CorrResult;

export interface Finding {
  best: Result;
  /** Ugyanaz a pár a többi késleltetéssel (a részletes nézethez). */
  lags: Result[];
}

export interface AnalysisOutput {
  findings: Finding[];
  /** Minden vizsgált pár eredménye (szűréshez, részletes nézethez). */
  all: Result[];
  variables: VariableDef[];
  /** Napok száma, amelyeken volt adat. */
  dataDays: number;
  /** Szokásonként: hány nap van a két csoportban, és hány hiányzik még a minimumhoz. */
  coverage: Array<{ id: string; label: string; n1: number; n0: number; missing: number }>;
  totalDays: number;
}

export interface AnalysisOptions {
  thresholds?: Thresholds;
  /** Csak az utolsó N nap (null = minden). */
  periodDays?: number | null;
}

/** Az előzmény az X napon, az eredmény az X + k napon: (előzmény, eredmény) párok a meglévő értékekből. */
function pairs(a: (number | null)[], b: (number | null)[], lag: number, start: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let i = start; i + lag < a.length; i++) {
    const x = a[i];
    const y = b[i + lag];
    if (x !== null && y !== null) out.push([x, y, i + lag]);
  }
  return out;
}

function classifyGroup(n1: number, n0: number, d: number, q: number, t: Thresholds): Tier {
  const n = Math.min(n1, n0);
  const ad = Math.abs(d);
  if (n >= t.strongMinN && ad >= t.strongD && q < t.strongP) return 'strong';
  if (n >= t.mediumMinN && ad >= t.mediumD && q < t.mediumP) return 'medium';
  if (n >= t.watchMinN && ad >= t.watchD) return 'watch';
  return 'none';
}

function classifyCorr(n: number, r: number, q: number, t: Thresholds): Tier {
  // Korrelációnál a teljes elemszámot a „mindkét csoport” feltétel kétszereseként kezeljük.
  const ar = Math.abs(r);
  if (n >= t.strongMinN * 2 && ar >= t.strongR && q < t.strongP) return 'strong';
  if (n >= t.mediumMinN * 2 && ar >= t.mediumR && q < t.mediumP) return 'medium';
  return 'none';
}

function effectSize(r: Result): number {
  return r.type === 'group' ? Math.abs(r.d) : Math.abs(r.r) * 2; // r ≈ d/2 nagyságrendben
}

function round(x: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

export function analyze(table: DailyTable, options: AnalysisOptions = {}): AnalysisOutput {
  const t = options.thresholds ?? DEFAULT_THRESHOLDS;
  const n = table.dates.length;
  const start = options.periodDays ? Math.max(0, n - options.periodDays) : 0;
  const vars = table.variables;
  const binaryAnte = vars.filter((v) => v.antecedent && v.kind === 'binary');
  const numericAnte = vars.filter((v) => v.antecedent && v.kind === 'numeric');
  const outcomes = vars.filter((v) => v.outcome);
  const results: Result[] = [];
  const weekendFlags = table.dates.map((d) => weekdayIndex(d) >= 5);

  for (const a of binaryAnte) {
    for (const o of outcomes) {
      if (a.id === o.id || (a.source && a.source === o.source)) continue;
      for (const lag of LAGS) {
        const ps = pairs(table.values[a.id], table.values[o.id], lag, start);
        const g1 = ps.filter((p) => p[0] === 1);
        const g0 = ps.filter((p) => p[0] === 0);
        if (g1.length < 3 || g0.length < 3) continue;
        const v1 = g1.map((p) => p[1]);
        const v0 = g0.map((p) => p[1]);
        const w = welchTest(v1, v0);
        const split = (wk: boolean) => {
          const s1 = g1.filter((p) => weekendFlags[p[2]] === wk).map((p) => p[1]);
          const s0 = g0.filter((p) => weekendFlags[p[2]] === wk).map((p) => p[1]);
          return { diff: s1.length >= 3 && s0.length >= 3 ? round(mean(s1) - mean(s0)) : null, n1: s1.length, n0: s0.length };
        };
        const m1 = mean(v1);
        const m0 = mean(v0);
        results.push({
          type: 'group',
          key: `${a.id}>${o.id}@${lag}`,
          antecedent: a.id,
          outcome: o.id,
          lag,
          n1: v1.length,
          n0: v0.length,
          mean1: round(m1),
          mean0: round(m0),
          diff: round(m1 - m0),
          d: round(cohenD(v1, v0)),
          p: w.p,
          q: 1,
          tier: 'none',
          weekday: split(false),
          weekend: split(true),
          weekendWarning: false,
          values1: v1,
          values0: v0,
        });
      }
    }
  }

  for (const a of numericAnte) {
    for (const o of outcomes) {
      if (a.id === o.id || (a.source && a.source === o.source)) continue;
      for (const lag of LAGS) {
        const ps = pairs(table.values[a.id], table.values[o.id], lag, start);
        if (ps.length < 8) continue;
        const x = ps.map((p) => p[0]);
        const y = ps.map((p) => p[1]);
        if (new Set(x).size < 3) continue;
        const c = spearman(x, y);
        results.push({
          type: 'corr',
          key: `${a.id}>${o.id}@${lag}`,
          antecedent: a.id,
          outcome: o.id,
          lag,
          r: round(c.r),
          n: c.n,
          p: c.p,
          q: 1,
          tier: 'none',
          terciles: terciles(x, y).map((g) => ({ ...g, mean: round(g.mean) })),
          points: ps.map((p) => [p[0], p[1]]),
        });
      }
    }
  }

  // Benjamini–Hochberg az összes egyszerre vizsgált párra.
  const qs = benjaminiHochberg(results.map((r) => r.p));
  results.forEach((r, i) => {
    r.q = qs[i];
    if (r.type === 'group') {
      r.tier = classifyGroup(r.n1, r.n0, r.d, r.q, t);
      const sameSign = r.weekday.diff !== null && r.weekend.diff !== null && Math.sign(r.weekday.diff) === Math.sign(r.weekend.diff);
      r.weekendWarning = !sameSign;
    } else {
      r.tier = classifyCorr(r.n, r.r, r.q, t);
    }
  });

  // Ugyanaz a pár több késleltetéssel: csak a legerősebb jelenik meg.
  const byPair = new Map<string, Result[]>();
  for (const r of results) {
    const k = `${r.antecedent}>${r.outcome}`;
    if (!byPair.has(k)) byPair.set(k, []);
    byPair.get(k)!.push(r);
  }
  const findings: Finding[] = [];
  for (const list of byPair.values()) {
    const sorted = [...list].sort((x, y) => TIER_RANK[y.tier] - TIER_RANK[x.tier] || effectSize(y) - effectSize(x));
    if (sorted[0].tier !== 'none') findings.push({ best: sorted[0], lags: [...list].sort((x, y) => x.lag - y.lag) });
  }
  findings.sort((x, y) => TIER_RANK[y.best.tier] - TIER_RANK[x.best.tier] || effectSize(y.best) - effectSize(x.best));

  // Adatmennyiség: napok, amelyeken legalább egy szokás vagy napló érték van.
  const ids = vars.filter((v) => v.group !== 'computed').map((v) => v.id);
  let dataDays = 0;
  for (let i = start; i < n; i++) if (ids.some((id) => table.values[id][i] !== null)) dataDays++;

  const coverage = vars
    .filter((v) => v.group === 'habit' && v.kind === 'binary')
    .map((v) => {
      const s = table.values[v.id].slice(start);
      const n1 = s.filter((x) => x === 1).length;
      const n0 = s.filter((x) => x === 0).length;
      return { id: v.id, label: v.label, n1, n0, missing: Math.max(0, t.watchMinN - n1) + Math.max(0, t.watchMinN - n0) };
    });

  return { findings, all: results, variables: vars, dataDays, coverage, totalDays: n - start };
}
