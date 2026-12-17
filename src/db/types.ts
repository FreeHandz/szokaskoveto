// Az adatmodell típusai (SPEC.md → Adatmodell).
// Minden rekord: id (UUID), createdAt, updatedAt, deletedAt (null, ha él).

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Fejlesztői mintaadat: soha nem kerül mentésbe, egy gombbal eltávolítható. */
  sample?: boolean;
}

export type HabitType = 'binary' | 'quantity' | 'duration';
/** Építendő, kerülendő, vagy semleges (csak követjük, se jó, se rossz – pl. kávé). */
export type HabitPolarity = 'build' | 'avoid' | 'neutral';
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'anytime';

export type HabitSchedule =
  | { kind: 'daily' }
  | { kind: 'days'; days: number[] } // 0 = hétfő … 6 = vasárnap
  | { kind: 'timesPerWeek'; timesPerWeek: number };

export interface Habit extends BaseRecord {
  name: string;
  type: HabitType;
  polarity: HabitPolarity;
  unit: string | null;
  step: number | null;
  target: number | null;
  targetPeriod: 'day' | 'week';
  schedule: HabitSchedule;
  timeOfDay: TimeOfDay;
  color: string;
  icon: string | null;
  order: number;
  archivedAt: string | null;
  /** Automatikusan számolt szokás azonosítója (pl. 'bedtimeOnTime'), különben null. */
  auto?: string | null;
  /** Minimum cél (a „target” az ideális): rossz napon ez is sikernek számít. */
  minTarget?: number | null;
  /** „Miért csinálom?” – gyengébb napokon megjelenik a kártyán. */
  why?: string | null;
  /** Szokásláncolás: ennek a szokásnak a teljesítése után javasoljuk ezt. */
  chainAfter?: string | null;
  /** Mérés (pl. testsúly): a kimaradt nap hiányzó adat, nem 0. */
  measure?: boolean;
}

export interface HabitEntry extends BaseRecord {
  habitId: string;
  date: string;
  value: number;
  note: string | null;
  /** A bejelölés időpontja (ÓÓ:PP); több koppintásnál az első. */
  time?: string | null;
  /** Többször jelölhető szokásnál (pl. kávé) minden koppintás időpontja, időrendben. */
  times?: string[];
  /** Építendőnél: miért maradt ki. */
  skipReason?: string | null;
  /** Kerülendőnél: mi előzte meg. */
  triggers?: string[];
}

export interface Timer extends BaseRecord {
  habitId: string;
  date: string;
  startedAt: string;
}

export type JournalKind = 'evening' | 'morning';

export interface JournalMetric extends BaseRecord {
  name: string;
  kind: JournalKind;
  min: number;
  max: number;
  lowLabel: string;
  highLabel: string;
  invert: boolean;
  order: number;
  archivedAt: string | null;
}

export interface JournalEntry extends BaseRecord {
  date: string;
  kind: JournalKind;
  ratings: Record<string, number>;
  tagIds: string[];
  text: string;
  bedTime: string | null;
  wakeTime: string | null;
  /** Napközbeni gyors energiamérések (csak az esti, azaz a napi bejegyzésen). */
  energyChecks?: EnergyCheck[];
  /** Az aznapi étkezések (csak az esti, azaz a napi bejegyzésen). */
  meals?: MealLog[];
  /** Az aznapi események, pl. koncert, mozi (csak az esti, azaz a napi bejegyzésen). */
  events?: DayEvent[];
  /** Napközbeni érzések (csak az esti, azaz a napi bejegyzésen). */
  feelings?: FeelingLog[];
}

export interface FeelingLog {
  id: string;
  /** Az érzés neve (lásd FEELINGS); saját is lehet. */
  name: string;
  /** Erősség 1–5. */
  intensity: number;
  time: string | null;
  note?: string;
}

export interface DayEvent {
  id: string;
  /** Az esemény neve; az elemzés kis- és nagybetűtől függetlenül csoportosít. */
  name: string;
  time: string | null;
  note?: string;
  /** Tünetnél az erősség 1–5 (nem kötelező). */
  intensity?: number;
}

export type MealKind = 'breakfast' | 'lunch' | 'dinner' | 'snack';
/** Mennyire illett az étkezés a céljaidhoz; 'skipped': kimaradt. */
export type MealRating = 'good' | 'ok' | 'poor' | 'skipped';

export interface MealLog {
  id: string;
  kind: MealKind;
  rating: MealRating;
  /** A koppintás ideje (ÓÓ:PP); pótlásnál üres, kézzel megadható. */
  time: string | null;
  tags: string[];
}

export interface EnergyCheck {
  time: string;
  value: number;
}

export type DayOffKind = 'sick' | 'travel' | 'vacation' | 'rest';

export interface Tag extends BaseRecord {
  name: string;
  group: string;
  archivedAt: string | null;
}

export type HealthSource = 'manual' | 'csv' | 'auto';

export interface HealthDaily extends BaseRecord {
  date: string;
  sleepMinutes: number | null;
  sleepScore: number | null;
  bedTime: string | null;
  wakeTime: string | null;
  restingHr: number | null;
  hrv: number | null;
  avgStress: number | null;
  bodyBatteryMax: number | null;
  steps: number | null;
  sources: Partial<Record<string, HealthSource>>;
}

export interface Todo extends BaseRecord {
  title: string;
  status: 'open' | 'done';
  bucket: 'today' | 'later';
  dueDate: string | null;
  priority: 'normal' | 'high';
  order: number;
  completedAt: string | null;
  /** Ismétlődés: teljesítéskor új példány jön létre a következő határidővel. */
  repeat?: 'weekly' | 'monthly' | null;
  /** Energiaigény: alacsony energiánál a könnyűek kerülnek előre. */
  energy?: 'easy' | 'hard' | null;
  /** Ismétlődőnél: a teljesítéskor létrehozott következő példány (hogy újbóli pipálás ne duplikáljon). */
  spawnedId?: string | null;
}

/** Kulcs–érték beállítás. A kulcs az elsődleges kulcs, de a többi rekordhoz hasonlóan van id-ja is. */
export interface Setting extends BaseRecord {
  key: string;
  value: unknown;
}

/** A mentésbe kerülő táblák adatai. */
export interface BackupData {
  habits: Habit[];
  habitEntries: HabitEntry[];
  timers: Timer[];
  journalMetrics: JournalMetric[];
  journalEntries: JournalEntry[];
  tags: Tag[];
  healthDaily: HealthDaily[];
  todos: Todo[];
  settings: Setting[];
}

export type DataTableName = keyof BackupData;

export const DATA_TABLES: DataTableName[] = [
  'habits',
  'habitEntries',
  'timers',
  'journalMetrics',
  'journalEntries',
  'tags',
  'healthDaily',
  'todos',
  'settings',
];

export const TABLE_LABELS: Record<DataTableName, string> = {
  habits: 'Szokások',
  habitEntries: 'Szokásbejegyzések',
  timers: 'Futó stopperek',
  journalMetrics: 'Naplóskálák',
  journalEntries: 'Naplóbejegyzések',
  tags: 'Címkék',
  healthDaily: 'Egészségadatok',
  todos: 'Teendők',
  settings: 'Beállítások',
};

export interface Snapshot {
  id: string;
  takenAt: string;
  reason: SnapshotReason;
  data: BackupData;
  checksum: string;
  counts: Record<DataTableName, number>;
  schemaVersion: number;
}

export type SnapshotReason = 'daily' | 'before-import' | 'before-restore' | 'before-migration' | 'manual';

/** Csak ezen a gépen érvényes állapot, nem kerül mentésbe (pl. mappa-engedély). */
export interface LocalStateRow {
  key: string;
  value: unknown;
}
