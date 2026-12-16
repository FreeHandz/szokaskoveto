// Belső pillanatképek egy külön IndexedDB-táblában. Az utolsó 30 marad meg.
import type { AppDB } from '../db/db';
import { DATA_TABLES, type BackupData, type Snapshot, type SnapshotReason } from '../db/types';
import { logicalDate } from '../lib/day';
import { buildSnapshotRecord, totalRecords } from './format';

export const MAX_SNAPSHOTS = 30;

/** Az összes adattábla tartalma (a kukában lévő rekordokkal együtt), egy tranzakcióban. */
export async function collectData(db: AppDB): Promise<BackupData> {
  const out = {} as Record<string, unknown[]>;
  await db.transaction('r', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) out[t] = await db.table(t).toArray();
  });
  return out as unknown as BackupData;
}

export async function takeSnapshot(db: AppDB, reason: SnapshotReason, now = new Date()): Promise<Snapshot> {
  const snapshot = await buildSnapshotRecord(await collectData(db), reason, now);
  await db.snapshots.add(snapshot);
  await pruneSnapshots(db);
  return snapshot;
}

export async function pruneSnapshots(db: AppDB): Promise<void> {
  const keys = await db.snapshots.orderBy('takenAt').reverse().primaryKeys();
  if (keys.length > MAX_SNAPSHOTS) await db.snapshots.bulkDelete(keys.slice(MAX_SNAPSHOTS));
}

/** Napi pillanatkép az aznapi első megnyitáskor (üres adatbázisról nem készül). */
export async function ensureDailySnapshot(db: AppDB, now = new Date(), boundary?: string): Promise<Snapshot | null> {
  const today = logicalDate(now, boundary);
  const last = await db.localState.get('lastDailySnapshotDate');
  if (last?.value === today) return null;
  const data = await collectData(db);
  const counts = Object.fromEntries(DATA_TABLES.map((t) => [t, data[t].length]));
  if (totalRecords(counts) === 0) return null;
  const snapshot = await buildSnapshotRecord(data, 'daily', now);
  await db.snapshots.add(snapshot);
  await pruneSnapshots(db);
  await db.localState.put({ key: 'lastDailySnapshotDate', value: today });
  return snapshot;
}

export interface SnapshotSummary {
  id: string;
  takenAt: string;
  reason: SnapshotReason;
  total: number;
  counts: Snapshot['counts'];
}

export async function listSnapshots(db: AppDB): Promise<SnapshotSummary[]> {
  const all = await db.snapshots.orderBy('takenAt').reverse().toArray();
  return all.map((s) => ({ id: s.id, takenAt: s.takenAt, reason: s.reason, total: totalRecords(s.counts), counts: s.counts }));
}

export const SNAPSHOT_REASON_LABELS: Record<SnapshotReason, string> = {
  daily: 'Napi',
  'before-import': 'Import előtt',
  'before-restore': 'Visszaállítás előtt',
  'before-migration': 'Frissítés előtt',
  manual: 'Kézi',
};
