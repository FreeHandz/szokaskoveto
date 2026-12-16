// Havi és éves visszatekintés: a választott időszak átlagai az előzőhöz képest,
// valamint a legerősebb új összefüggés (ami az előző időszak végéig még nem látszott).
import { addDays } from '../lib/day';
import { analyze, type Finding, type Thresholds } from './analyze';
import type { DailyTable, VariableDef } from './buildDailyTable';

export interface Period {
  from: string;
  to: string;
  label: string;
}

const HU_MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];

export function monthPeriod(ym: string): Period {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}`, label: `${y}. ${HU_MONTHS[m - 1]}` };
}

export function yearPeriod(y: number): Period {
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}` };
}

export function previousPeriod(p: Period, kind: 'month' | 'year'): Period {
  if (kind === 'year') return yearPeriod(Number(p.from.slice(0, 4)) - 1);
  const prev = addDays(p.from, -1);
  return monthPeriod(prev.slice(0, 7));
}

export interface ReviewRow {
  def: VariableDef;
  cur: number | null;
  prev: number | null;
  curN: number;
  /** A változás iránya a jó irányhoz képest (fordított skálánál a csökkenés a jó). */
  better: boolean | null;
}

function stats(table: DailyTable, id: string, p: Period): { mean: number | null; n: number } {
  let s = 0;
  let n = 0;
  table.dates.forEach((d, i) => {
    if (d < p.from || d > p.to) return;
    const v = table.values[id]?.[i];
    if (v === null || v === undefined) return;
    s += v;
    n++;
  });
  return { mean: n ? s / n : null, n };
}

function slice(table: DailyTable, to: string): DailyTable {
  const n = table.dates.filter((d) => d <= to).length;
  return {
    dates: table.dates.slice(0, n),
    variables: table.variables,
    values: Object.fromEntries(Object.entries(table.values).map(([k, v]) => [k, v.slice(0, n)])),
  };
}

export interface Review {
  outcomes: ReviewRow[];
  habits: ReviewRow[];
  dataDays: number;
  newFinding: Finding | null;
  topFinding: Finding | null;
}

export function buildReview(table: DailyTable, cur: Period, prev: Period, thresholds?: Thresholds): Review {
  const row = (def: VariableDef): ReviewRow => {
    const a = stats(table, def.id, cur);
    const b = stats(table, def.id, prev);
    let better: boolean | null = null;
    if (a.mean !== null && b.mean !== null && Math.abs(a.mean - b.mean) > 1e-9) {
      const up = a.mean > b.mean;
      better = def.invert || def.avoid ? !up : up;
    }
    return { def, cur: a.mean, prev: b.mean, curN: a.n, better };
  };
  const outcomes = table.variables.filter((v) => v.outcome && (v.group === 'journal' || v.group === 'health' || v.id === 'computed:todosDone')).map(row).filter((r) => r.curN > 0);
  const habits = table.variables.filter((v) => v.id.startsWith('habit:')).map(row).filter((r) => r.curN > 0);
  const dataDays = table.dates.filter((d, i) => d >= cur.from && d <= cur.to && table.variables.some((v) => v.group !== 'computed' && table.values[v.id][i] !== null)).length;

  // Összefüggések: az időszak végéig, illetve az előző időszak végéig látható találatok.
  const now = analyze(slice(table, cur.to), { thresholds });
  const before = analyze(slice(table, prev.to), { thresholds });
  const seen = new Set(before.findings.map((f) => f.best.key));
  const newFinding = now.findings.find((f) => !seen.has(f.best.key) && f.best.tier !== 'none') ?? null;
  return { outcomes, habits, dataDays, newFinding, topFinding: now.findings[0] ?? null };
}
