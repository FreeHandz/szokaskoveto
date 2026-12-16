// Egészségadatok tömeges beírása (CSV-import és a garmin/ mappa). Kézzel bevitt értéket alapból nem ír felül.
import type { HealthField } from '../features/health/fields';
import { getDb } from './db';
import { baseFields, nowIso } from './repo';
import type { HealthDaily, HealthSource } from './types';

export interface HealthWrite {
  date: string;
  values: Partial<Record<HealthField, number | string>>;
}

export interface ImportSummary {
  days: number;
  fields: number;
  skippedManual: number;
}

function emptyRow(date: string): HealthDaily {
  return {
    ...baseFields(),
    date,
    sleepMinutes: null,
    sleepScore: null,
    bedTime: null,
    wakeTime: null,
    restingHr: null,
    hrv: null,
    avgStress: null,
    bodyBatteryMax: null,
    steps: null,
    sources: {},
  };
}

/**
 * @param overwrite – mely (dátum|mező) kézi értékek írhatók felül; 'all' = mind. Alapból egyik sem.
 */
export async function writeHealth(writes: HealthWrite[], source: HealthSource, overwrite: Set<string> | 'all' = new Set()): Promise<ImportSummary> {
  const db = getDb();
  const summary: ImportSummary = { days: 0, fields: 0, skippedManual: 0 };
  await db.transaction('rw', db.healthDaily, async () => {
    for (const w of writes) {
      const existing = await db.healthDaily.where('date').equals(w.date).first();
      const cur = existing ? (existing.deletedAt ? { ...emptyRow(w.date), id: existing.id } : existing) : emptyRow(w.date);
      const next: HealthDaily = { ...cur, sources: { ...cur.sources } };
      let changed = 0;
      for (const [field, value] of Object.entries(w.values) as Array<[HealthField, number | string]>) {
        const old = cur[field];
        if (old === value) continue;
        const oldSource = cur.sources?.[field];
        const isManual = old !== null && old !== undefined && (oldSource ?? 'manual') === 'manual';
        if (isManual && overwrite !== 'all' && !overwrite.has(`${w.date}|${field}`)) {
          summary.skippedManual++;
          continue;
        }
        (next as unknown as Record<string, unknown>)[field] = value;
        next.sources[field] = source;
        changed++;
      }
      if (changed) {
        await db.healthDaily.put({ ...next, deletedAt: null, updatedAt: nowIso() });
        summary.days++;
        summary.fields += changed;
      }
    }
  });
  return summary;
}
