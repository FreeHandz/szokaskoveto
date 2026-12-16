// A mentésfájl formátuma és az ellenőrzőösszeg. Nem függ az adatbázis-példánytól.
import { CURRENT_SCHEMA_VERSION } from '../db/schema';
import { DATA_TABLES, type BackupData, type DataTableName, type Snapshot, type SnapshotReason } from '../db/types';

export const BACKUP_FORMAT = 'szokaskoveto-backup';
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0-test';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  counts: Record<DataTableName, number>;
  checksum: string; // SHA-256 hex a JSON.stringify(data) szövegről
  data: BackupData;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function checksumOf(data: BackupData): Promise<string> {
  return sha256Hex(JSON.stringify(data));
}

export function countRecords(data: BackupData): Record<DataTableName, number> {
  return Object.fromEntries(DATA_TABLES.map((t) => [t, data[t]?.length ?? 0])) as Record<DataTableName, number>;
}

export function totalRecords(counts: Partial<Record<string, number>>): number {
  return Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

export function emptyData(): BackupData {
  return Object.fromEntries(DATA_TABLES.map((t) => [t, []])) as unknown as BackupData;
}

/** A mintaadat (fejlesztői mód) soha nem kerül mentésbe. */
export function stripSampleData(data: BackupData): BackupData {
  const out = emptyData() as unknown as Record<string, unknown[]>;
  for (const t of DATA_TABLES) {
    out[t] = (data[t] as unknown as Array<{ sample?: boolean }>).filter((r) => r.sample !== true);
  }
  return out as unknown as BackupData;
}

export async function buildBackupFile(data: BackupData, now: Date): Promise<BackupFile> {
  const clean = stripSampleData(data);
  return {
    format: BACKUP_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: now.toISOString(),
    counts: countRecords(clean),
    checksum: await checksumOf(clean),
    data: clean,
  };
}

export function serializeBackup(file: BackupFile): string {
  return JSON.stringify(file);
}

export async function buildSnapshotRecord(
  data: BackupData,
  reason: SnapshotReason,
  now: Date,
  schemaVersion: number = CURRENT_SCHEMA_VERSION,
): Promise<Snapshot> {
  const clean = stripSampleData(data);
  return {
    id: crypto.randomUUID(),
    takenAt: now.toISOString(),
    reason,
    data: clean,
    checksum: await checksumOf(clean),
    counts: countRecords(clean),
    schemaVersion,
  };
}

/** A dátummezők alapján a mentés által lefedett időszak. */
export function dateRangeOf(data: BackupData): { from: string; to: string } | null {
  const dates: string[] = [];
  for (const t of ['habitEntries', 'journalEntries', 'healthDaily'] as const) {
    for (const r of data[t]) if (typeof r.date === 'string') dates.push(r.date);
  }
  for (const r of data.todos) dates.push(r.createdAt.slice(0, 10));
  if (dates.length === 0) return null;
  dates.sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}
