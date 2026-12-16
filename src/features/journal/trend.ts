// Napi értékek és 7 napos mozgóátlag a trenddiagramokhoz (tiszta függvény).
import { addDays } from '../../lib/day';

export interface TrendPoint {
  date: string;
  value: number | null;
  avg7: number | null;
}

/**
 * Napi sor `from`-tól `to`-ig. A mozgóátlag az adott napig tartó 7 nap meglévő értékeinek átlaga
 * (legalább 3 érték kell hozzá); a hiányzó napok kimaradnak, nem nullák.
 */
export function trendSeries(values: Map<string, number>, from: string, to: string, minPoints = 3): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const window: number[] = [];
    for (let i = 0; i < 7; i++) {
      const v = values.get(addDays(d, -i));
      if (v !== undefined) window.push(v);
    }
    out.push({
      date: d,
      value: values.get(d) ?? null,
      avg7: window.length >= minPoints ? Math.round((window.reduce((a, b) => a + b, 0) / window.length) * 100) / 100 : null,
    });
  }
  return out;
}
