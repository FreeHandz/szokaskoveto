// Import és visszaállítás. Előtte mindig pillanatkép készül; minden írás egy tranzakcióban.
import type { AppDB } from '../db/db';
import { CURRENT_SCHEMA_VERSION, primaryKeyOf, UNIQUE_KEYS } from '../db/schema';
import { DATA_TABLES, type BackupData, type DataTableName } from '../db/types';
import { checksumOf, type BackupFile } from './format';
import { dedupeMetricsAndTags } from '../db/dedupe';
import { takeSnapshot } from './snapshots';
import { migrateBackupData } from './validate';

export type ImportMode = 'replace' | 'merge';

type Row = Record<string, unknown> & { updatedAt: string };

function allTables(db: AppDB) {
  return DATA_TABLES.map((t) => db.table(t));
}

/** Az összes adattábla tartalmát lecseréli. A mintaadatot (sample) megtartja. */
export async function replaceAllData(db: AppDB, data: BackupData): Promise<void> {
  await db.transaction('rw', allTables(db), async () => {
    for (const t of DATA_TABLES) {
      const table = db.table(t);
      const keep = (await table.toArray()).filter((r: { sample?: boolean }) => r.sample === true);
      await table.clear();
      await table.bulkAdd([...(data[t] as unknown[]), ...keep]);
    }
  });
}

export interface MergeStats {
  added: number;
  updated: number;
  unchanged: number;
}

function uniqueKeyValue(table: DataTableName, row: Row): unknown[] | null {
  const fields = UNIQUE_KEYS[table];
  return fields ? fields.map((f) => row[f]) : null;
}

/** Egyesítés: rekordonként az updatedAt szerint újabb nyer (egyenlőségnél a meglévő marad). */
export async function mergeData(db: AppDB, data: BackupData): Promise<MergeStats> {
  const stats: MergeStats = { added: 0, updated: 0, unchanged: 0 };
  await db.transaction('rw', allTables(db), async () => {
    for (const t of DATA_TABLES) {
      const table = db.table(t);
      const pk = primaryKeyOf(t);
      const uniqueFields = UNIQUE_KEYS[t];
      for (const incoming of data[t] as unknown as Row[]) {
        const byPk = (await table.get(incoming[pk] as string)) as Row | undefined;
        const uk = uniqueKeyValue(t, incoming);
        let byUnique: Row | undefined;
        if (uk && uniqueFields) {
          const indexName = uniqueFields.length > 1 ? `[${uniqueFields.join('+')}]` : uniqueFields[0];
          byUnique = (await table.where(indexName).equals((uk.length > 1 ? uk : uk[0]) as string).first()) as Row | undefined;
          if (byUnique && byUnique[pk] === incoming[pk]) byUnique = undefined;
        }
        const rivals = [byPk, byUnique].filter((r): r is Row => !!r);
        if (rivals.length === 0) {
          await table.add(incoming);
          stats.added++;
          continue;
        }
        const newestExisting = rivals.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b));
        if (incoming.updatedAt > newestExisting.updatedAt) {
          if (byUnique) await table.delete(byUnique[pk] as string);
          await table.put(incoming);
          stats.updated++;
        } else {
          stats.unchanged++;
        }
      }
    }
    // Több eszközön létrehozott azonos nevű skálák és címkék összevonása.
    await dedupeMetricsAndTags(db);
  });
  return stats;
}

export interface ImportResult {
  snapshotId: string;
  merge?: MergeStats;
}

/** Ellenőrzött mentésfájl betöltése. Előtte pillanatkép készül. */
export async function importBackup(
  db: AppDB,
  file: BackupFile,
  mode: ImportMode,
  reason: 'before-import' | 'before-restore' = 'before-import',
): Promise<ImportResult> {
  if ((await checksumOf(file.data)) !== file.checksum) {
    throw new Error('Az ellenőrzőösszeg nem egyezik, a betöltés megszakadt. Semmi nem változott.');
  }
  const snapshot = await takeSnapshot(db, reason);
  if (mode === 'replace') {
    await replaceAllData(db, file.data);
    return { snapshotId: snapshot.id };
  }
  return { snapshotId: snapshot.id, merge: await mergeData(db, file.data) };
}

/** Belső pillanatkép visszatöltése (előtte újabb pillanatkép készül). */
export async function restoreSnapshot(db: AppDB, snapshotId: string): Promise<ImportResult> {
  const snap = await db.snapshots.get(snapshotId);
  if (!snap) throw new Error('A pillanatkép nem található.');
  if ((await checksumOf(snap.data)) !== snap.checksum) {
    throw new Error('A pillanatkép sérült (az ellenőrzőösszeg nem egyezik). Semmi nem változott.');
  }
  const data =
    snap.schemaVersion < CURRENT_SCHEMA_VERSION ? migrateBackupData(snap.data, snap.schemaVersion) : snap.data;
  const before = await takeSnapshot(db, 'before-restore');
  await replaceAllData(db, data);
  return { snapshotId: before.id };
}
