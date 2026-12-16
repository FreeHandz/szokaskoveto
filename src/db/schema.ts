import type { Transaction } from 'dexie';

/**
 * Számozott sémaverziók. Minden sémaváltozás új elemet kap a lista végén;
 * régit módosítani tilos. Az `upgrade` a régi adatokat alakítja át.
 * Migráció előtt az openAppDatabase automatikusan pillanatképet készít.
 *
 * Minden új verzióhoz kell egy teszt (tests/unit/migrations.test.ts), amely
 * az előző verzió minta-adatbázisán ellenőrzi az átalakítást.
 */
export interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void> | void;
}

export const SCHEMA_VERSIONS: SchemaVersion[] = [
  {
    version: 1,
    stores: {
      habits: 'id, order, archivedAt, deletedAt',
      habitEntries: 'id, &[habitId+date], habitId, date, deletedAt',
      timers: 'id, habitId, deletedAt',
      journalMetrics: 'id, kind, order, deletedAt',
      journalEntries: 'id, &[date+kind], date, deletedAt',
      tags: 'id, group, deletedAt',
      healthDaily: 'id, &date, deletedAt',
      todos: 'id, status, bucket, order, dueDate, deletedAt',
      settings: 'key, deletedAt',
      snapshots: 'id, takenAt',
      localState: 'key',
    },
  },
];

export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSIONS[SCHEMA_VERSIONS.length - 1].version;

/** Táblánként az elsődleges kulcson kívüli egyedi kulcs(ok), az egyesítéshez. */
export const UNIQUE_KEYS: Partial<Record<string, string[]>> = {
  habitEntries: ['habitId', 'date'],
  journalEntries: ['date', 'kind'],
  healthDaily: ['date'],
};

/** Táblánként az elsődleges kulcs mezője. */
export const PRIMARY_KEYS: Record<string, string> = {
  settings: 'key',
};
export function primaryKeyOf(table: string): string {
  return PRIMARY_KEYS[table] ?? 'id';
}
