// „Alacsony energiájú nap?” – a reggeli energia-skála alsó harmada vagy a legutóbbi napközbeni mérés (1–2).
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '../../db/db';
import type { JournalEntry, JournalMetric } from '../../db/types';

export function morningEnergyMetric(metrics: JournalMetric[]): JournalMetric | undefined {
  const live = metrics.filter((m) => m.kind === 'morning' && !m.deletedAt && !m.archivedAt);
  return live.find((m) => /energ/i.test(m.name)) ?? live[0];
}

export function isLowEnergy(morning: JournalEntry | undefined, evening: JournalEntry | undefined, metrics: JournalMetric[]): boolean {
  const checks = evening?.energyChecks ?? [];
  if (checks.length) return checks[checks.length - 1].value <= 2;
  const m = morningEnergyMetric(metrics);
  const v = m && morning?.ratings[m.id];
  if (!m || v === undefined) return false;
  const lowEdge = m.min + (m.max - m.min) / 3;
  return m.invert ? v >= m.max - (m.max - m.min) / 3 : v <= lowEdge;
}

export function useLowEnergy(date: string): boolean {
  return (
    useLiveQuery(async () => {
      const db = getDb();
      const rows = (await db.journalEntries.where('date').equals(date).toArray()).filter((e) => !e.deletedAt);
      const metrics = await db.journalMetrics.toArray();
      return isLowEnergy(
        rows.find((r) => r.kind === 'morning'),
        rows.find((r) => r.kind === 'evening'),
        metrics,
      );
    }, [date]) ?? false
  );
}
