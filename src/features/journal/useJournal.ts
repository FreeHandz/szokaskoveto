import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '../../db/db';
import type { HealthDaily, JournalEntry, JournalKind, JournalMetric, Tag } from '../../db/types';

export async function activeMetrics(kind?: JournalKind): Promise<JournalMetric[]> {
  const all = await getDb().journalMetrics.orderBy('order').toArray();
  return all.filter((m) => !m.deletedAt && !m.archivedAt && (!kind || m.kind === kind));
}

export async function activeTags(): Promise<Tag[]> {
  return (await getDb().tags.toArray()).filter((t) => !t.deletedAt && !t.archivedAt);
}

export interface JournalDay {
  metrics: JournalMetric[];
  entry: JournalEntry | undefined;
  tags: Tag[];
  health: HealthDaily | undefined;
}

export function useJournalDay(date: string, kind: JournalKind): JournalDay | undefined {
  return useLiveQuery(async () => {
    const db = getDb();
    const entry = await db.journalEntries.where('[date+kind]').equals([date, kind]).first();
    const health = await db.healthDaily.where('date').equals(date).first();
    return {
      metrics: await activeMetrics(kind),
      entry: entry && !entry.deletedAt ? entry : undefined,
      tags: kind === 'evening' ? await activeTags() : [],
      health: health && !health.deletedAt ? health : undefined,
    };
  }, [date, kind]);
}

/** Hány skála van kitöltve a bejegyzésben (csak az aktív skálákat számolva). */
export function ratedCount(metrics: JournalMetric[], entry: JournalEntry | undefined): number {
  return metrics.filter((m) => entry?.ratings[m.id] !== undefined).length;
}

export const TAG_GROUP_ORDER = ['Testi', 'Társas', 'Munka', 'Környezet'];

export function groupTags(tags: Tag[]): [string, Tag[]][] {
  const groups = new Map<string, Tag[]>();
  for (const t of tags) {
    if (!groups.has(t.group)) groups.set(t.group, []);
    groups.get(t.group)!.push(t);
  }
  const rank = (g: string) => (TAG_GROUP_ORDER.includes(g) ? TAG_GROUP_ORDER.indexOf(g) : 99);
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'hu'))
    .map(([g, ts]) => [g, ts.sort((a, b) => a.name.localeCompare(b.name, 'hu'))]);
}
