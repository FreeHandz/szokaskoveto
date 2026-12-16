// Azonos nevű naplóskálák és címkék összevonása. Régebben minden eszköz véletlen azonosítóval hozta létre
// az alapértelmezett skálákat, így szinkron után többszörösen megjelentek. Minden eszközön ugyanazt a
// példányt tartjuk meg (legkorábbi createdAt, majd azonosító), így az eszközök nem ütköznek.
import type { AppDB } from './db';
import type { JournalEntry, JournalMetric, Setting, Tag } from './types';

export interface DedupeStats {
  metrics: number;
  tags: number;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
const older = <T extends { createdAt: string; id: string }>(a: T, b: T) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Csoportonként a megtartott példány és a többi (megtartott → duplikátumok). */
function groups<T extends { createdAt: string; id: string; deletedAt: string | null; sample?: boolean }>(rows: T[], key: (r: T) => string): Map<string, string> {
  const byKey = new Map<string, T[]>();
  for (const r of rows) {
    if (r.deletedAt || r.sample) continue; // mintaadatot nem vonunk össze
    const k = key(r);
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }
  const remap = new Map<string, string>(); // duplikátum id → megtartott id
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const [keep, ...dups] = [...list].sort(older);
    for (const d of dups) remap.set(d.id, keep.id);
  }
  return remap;
}

/** Tranzakción belül is hívható (a hívó tranzakciójában fut, ha az lefedi a táblákat). */
export async function dedupeMetricsAndTags(db: AppDB, now = new Date().toISOString()): Promise<DedupeStats> {
  const metrics = (await db.table('journalMetrics').toArray()) as JournalMetric[];
  const tags = (await db.table('tags').toArray()) as Tag[];
  const metricMap = groups(metrics, (m) => `${m.kind}|${norm(m.name)}`);
  const tagMap = groups(tags, (t) => norm(t.name));
  if (!metricMap.size && !tagMap.size) return { metrics: 0, tags: 0 };

  // Naplóbejegyzések átírása: az érték a megtartott skálára kerül (ha ott még nincs), a címke a megtartottra.
  const entries = (await db.table('journalEntries').toArray()) as JournalEntry[];
  for (const e of entries) {
    let changed = false;
    const ratings = { ...e.ratings };
    for (const [id, v] of Object.entries(e.ratings)) {
      const keep = metricMap.get(id);
      if (!keep) continue;
      if (ratings[keep] === undefined) ratings[keep] = v;
      delete ratings[id];
      changed = true;
    }
    let tagIds = e.tagIds;
    if (e.tagIds.some((t) => tagMap.has(t))) {
      tagIds = [...new Set(e.tagIds.map((t) => tagMap.get(t) ?? t))];
      changed = true;
    }
    if (changed) await db.table('journalEntries').put({ ...e, ratings, tagIds, updatedAt: now });
  }

  // A napi pontszámba választott skálák átírása.
  const score = (await db.table('settings').get('dayScoreMetrics')) as Setting | undefined;
  if (Array.isArray(score?.value) && (score.value as string[]).some((id) => metricMap.has(id))) {
    const value = [...new Set((score.value as string[]).map((id) => metricMap.get(id) ?? id))];
    await db.table('settings').put({ ...score, value, updatedAt: now });
  }

  // Duplikátumok a kukába (a törlés a szinkronnal a többi eszközre is átjut).
  for (const id of metricMap.keys()) await db.table('journalMetrics').update(id, { deletedAt: now, updatedAt: now });
  for (const id of tagMap.keys()) await db.table('tags').update(id, { deletedAt: now, updatedAt: now });
  return { metrics: metricMap.size, tags: tagMap.size };
}
