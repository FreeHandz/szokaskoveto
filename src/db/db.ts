import Dexie, { type Table } from 'dexie';
import { CURRENT_SCHEMA_VERSION, SCHEMA_VERSIONS, type SchemaVersion } from './schema';
import {
  DATA_TABLES,
  type BackupData,
  type Habit,
  type HabitEntry,
  type HealthDaily,
  type JournalEntry,
  type JournalMetric,
  type LocalStateRow,
  type Setting,
  type Snapshot,
  type Tag,
  type Timer,
  type Todo,
} from './types';
import { buildSnapshotRecord } from '../backup/format';

export const DEFAULT_DB_NAME = 'szokaskoveto';

type ChangeListener = () => void;

export class AppDB extends Dexie {
  habits!: Table<Habit, string>;
  habitEntries!: Table<HabitEntry, string>;
  timers!: Table<Timer, string>;
  journalMetrics!: Table<JournalMetric, string>;
  journalEntries!: Table<JournalEntry, string>;
  tags!: Table<Tag, string>;
  healthDaily!: Table<HealthDaily, string>;
  todos!: Table<Todo, string>;
  settings!: Table<Setting, string>;
  snapshots!: Table<Snapshot, string>;
  localState!: Table<LocalStateRow, string>;

  private changeListeners = new Set<ChangeListener>();
  private changeQueued = false;

  constructor(name: string, versions: SchemaVersion[] = SCHEMA_VERSIONS) {
    super(name, { autoOpen: false });
    for (const v of versions) {
      const version = this.version(v.version).stores(v.stores);
      if (v.upgrade) version.upgrade(v.upgrade);
    }
    // Minden adatváltozásról értesítés (a mappába mentés ütemezéséhez).
    for (const name of DATA_TABLES) {
      const table = this.table(name);
      const notify = () => this.queueChange();
      table.hook('creating', notify);
      table.hook('updating', notify);
      table.hook('deleting', notify);
    }
  }

  dataTable(name: keyof BackupData): Table<BackupData[keyof BackupData][number], string> {
    return this.table(name);
  }

  onDataChange(listener: ChangeListener): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  private queueChange() {
    if (this.changeQueued) return;
    this.changeQueued = true;
    setTimeout(() => {
      this.changeQueued = false;
      for (const l of this.changeListeners) l();
    }, 0);
  }
}

let current: AppDB | null = null;

export function getDb(): AppDB {
  if (!current) throw new Error('Az adatbázis még nincs megnyitva.');
  return current;
}

/** Csak teszteknek: az aktuális adatbázis lezárása. */
export function closeDb() {
  current?.close();
  current = null;
}

/**
 * Megnyitja az adatbázist. Ha a meglévő adatbázis régebbi sémaverziójú,
 * a migráció előtt a régi adatokról pillanatképet ír a snapshots táblába.
 */
export async function openAppDatabase(
  name: string = DEFAULT_DB_NAME,
  versions: SchemaVersion[] = SCHEMA_VERSIONS,
): Promise<AppDB> {
  const targetVersion = versions[versions.length - 1].version;
  await snapshotBeforeMigration(name, targetVersion);
  const db = new AppDB(name, versions);
  await db.open();
  current = db;
  return db;
}

async function snapshotBeforeMigration(name: string, targetVersion: number) {
  if (!(await Dexie.exists(name))) return;
  const probe = new Dexie(name);
  try {
    await probe.open();
    const existingVersion = probe.verno;
    if (existingVersion >= targetVersion) return;
    const tableNames = new Set(probe.tables.map((t) => t.name));
    if (!tableNames.has('snapshots')) return;
    const data = {} as Record<string, unknown[]>;
    for (const t of DATA_TABLES) {
      data[t] = tableNames.has(t) ? await probe.table(t).toArray() : [];
    }
    const snapshot = await buildSnapshotRecord(
      data as unknown as BackupData,
      'before-migration',
      new Date(),
      existingVersion,
    );
    await probe.table('snapshots').add(snapshot);
  } finally {
    probe.close();
  }
}

export { CURRENT_SCHEMA_VERSION };
