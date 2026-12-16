// Adatelérési függvények. A UI csak ezeken keresztül ír az adatbázisba.
import { getDb } from './db';
import { primaryKeyOf } from './schema';
import { DATA_TABLES, type BaseRecord, type DataTableName, type Setting } from './types';

export const TRASH_RETENTION_DAYS = 30;

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function baseFields(now = nowIso()): BaseRecord {
  return { id: newId(), createdAt: now, updatedAt: now, deletedAt: null };
}

type Row = BaseRecord & Record<string, unknown>;

export async function createRecord<T extends BaseRecord>(
  table: DataTableName,
  data: Omit<T, keyof BaseRecord> & Partial<BaseRecord>,
): Promise<T> {
  const record = { ...baseFields(), ...data } as unknown as T;
  await getDb().table(table).add(record);
  return record;
}

export async function updateRecord<T extends BaseRecord>(
  table: DataTableName,
  key: string,
  patch: Partial<Omit<T, 'id' | 'createdAt'>>,
): Promise<void> {
  await getDb().table(table).update(key, { ...patch, updatedAt: nowIso() });
}

export async function softDelete(table: DataTableName, key: string): Promise<void> {
  const now = nowIso();
  await getDb().table(table).update(key, { deletedAt: now, updatedAt: now });
}

export async function restoreFromTrash(table: DataTableName, key: string): Promise<void> {
  await getDb().table(table).update(key, { deletedAt: null, updatedAt: nowIso() });
}

// ---- Beállítások (szinkronizált, mentésbe kerül) ----

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await getDb().settings.get(key);
  return row && !row.deletedAt ? (row.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.settings, async () => {
    const existing = await db.settings.get(key);
    const now = nowIso();
    const row: Setting = existing
      ? { ...existing, value, updatedAt: now, deletedAt: null }
      : { id: key, key, value, createdAt: now, updatedAt: now, deletedAt: null };
    await db.settings.put(row);
  });
}

// ---- Helyi állapot (csak ezen a gépen, nem kerül mentésbe) ----

export async function getLocal<T>(key: string, fallback: T): Promise<T> {
  const row = await getDb().localState.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setLocal(key: string, value: unknown): Promise<void> {
  await getDb().localState.put({ key, value });
}

// ---- Kuka ----

export interface TrashItem {
  table: DataTableName;
  key: string;
  label: string;
  deletedAt: string;
}

function labelOf(row: Row): string {
  const name = row.name ?? row.title ?? row.key;
  if (typeof name === 'string' && name) return name;
  if (typeof row.date === 'string') return row.date;
  return row.id;
}

export async function listTrash(): Promise<TrashItem[]> {
  const db = getDb();
  const items: TrashItem[] = [];
  // A bejegyzéseket és stoppereket csak a visszavonás teszi kukába; ezek nem önálló elemek.
  for (const table of DATA_TABLES.filter((t) => t !== 'habitEntries' && t !== 'timers')) {
    const rows = (await db.table(table).where('deletedAt').above('').toArray()) as Row[];
    for (const row of rows) {
      items.push({
        table,
        key: String(row[primaryKeyOf(table)]),
        label: labelOf(row),
        deletedAt: row.deletedAt as string,
      });
    }
  }
  return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

/** A 30 napnál régebben kukába tett rekordok végleges törlése. A napi mentésekben megmaradnak. */
export async function purgeTrash(now = new Date()): Promise<number> {
  const db = getDb();
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * 86_400_000).toISOString();
  let purged = 0;
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const table of DATA_TABLES) {
      purged += await db.table(table).where('deletedAt').between('', cutoff, false, false).delete();
    }
  });
  return purged;
}

/** Igaz, ha nincs érdemi adat (a beállításokat nem számítva). */
export async function isDatabaseEmpty(): Promise<boolean> {
  const db = getDb();
  for (const table of DATA_TABLES) {
    if (table === 'settings') continue;
    if ((await db.table(table).count()) > 0) return false;
  }
  return true;
}
