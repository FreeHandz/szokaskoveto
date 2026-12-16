// Mentésfájl beolvasása és ellenőrzése: JSON → formátum → sémaverzió → Zod → ellenőrzőösszeg.
// Hiba esetén érthető magyar üzenetet ad, és semmit nem módosít.
import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from '../db/schema';
import { DATA_TABLES, TABLE_LABELS, type BackupData, type DataTableName } from '../db/types';
import { BACKUP_FORMAT, checksumOf, countRecords, dateRangeOf, totalRecords, type BackupFile } from './format';

const isoString = z.string().min(1);
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'nem YYYY-MM-DD dátum');

const base = z
  .object({
    id: z.string().min(1),
    createdAt: isoString,
    updatedAt: isoString,
    deletedAt: isoString.nullable(),
  })
  .passthrough();

const tableSchemas: Record<DataTableName, z.ZodTypeAny> = {
  habits: base.extend({
    name: z.string(),
    type: z.enum(['binary', 'quantity', 'duration']),
    polarity: z.enum(['build', 'avoid', 'neutral']),
  }),
  habitEntries: base.extend({ habitId: z.string().min(1), date: dateString, value: z.number().finite() }),
  timers: base.extend({ habitId: z.string().min(1), date: dateString, startedAt: isoString }),
  journalMetrics: base.extend({ name: z.string(), kind: z.enum(['evening', 'morning']), min: z.number(), max: z.number() }),
  journalEntries: base.extend({
    date: dateString,
    kind: z.enum(['evening', 'morning']),
    ratings: z.record(z.number()),
    tagIds: z.array(z.string()),
  }),
  tags: base.extend({ name: z.string(), group: z.string() }),
  healthDaily: base.extend({ date: dateString }),
  todos: base.extend({ title: z.string(), status: z.enum(['open', 'done']), bucket: z.enum(['today', 'later']) }),
  settings: base.extend({ key: z.string().min(1) }),
};

const dataSchema = z.object(
  Object.fromEntries(DATA_TABLES.map((t) => [t, z.array(tableSchemas[t])])) as unknown as Record<DataTableName, z.ZodTypeAny>,
);

const envelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.number().int(),
  appVersion: z.string(),
  exportedAt: isoString,
  counts: z.record(z.number().int().nonnegative()),
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
  data: z.unknown(),
});

export interface BackupPreview {
  counts: Record<DataTableName, number>;
  total: number;
  dateRange: { from: string; to: string } | null;
  exportedAt: string;
  appVersion: string;
  schemaVersion: number;
}

export type ParseResult =
  | { ok: true; file: BackupFile; preview: BackupPreview }
  | { ok: false; error: string };

/**
 * Régebbi sémaverziójú mentés adatainak átalakítása a jelenlegire.
 * Új sémaverziónál ide kerül a megfelelő lépés.
 */
export function migrateBackupData(data: BackupData, fromVersion: number): BackupData {
  let out = data;
  for (let v = fromVersion; v < CURRENT_SCHEMA_VERSION; v++) {
    // switch (v) { case 1: out = v1ToV2(out); break; }
    out = { ...out };
  }
  return out;
}

function describePath(path: (string | number)[]): string {
  const [table, index, ...rest] = path;
  if (typeof table !== 'string') return 'a fájl';
  const label = TABLE_LABELS[table as DataTableName] ?? table;
  if (index === undefined) return label;
  return `${label}, ${Number(index) + 1}. rekord${rest.length ? `, „${rest.join('.')}” mező` : ''}`;
}

export async function parseBackupText(text: string): Promise<ParseResult> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'A fájl nem olvasható: sérült vagy csonka (nem érvényes JSON).' };
  }
  return parseBackupObject(raw);
}

export async function parseBackupObject(raw: unknown): Promise<ParseResult> {
  if (typeof raw !== 'object' || raw === null || (raw as { format?: unknown }).format !== BACKUP_FORMAT) {
    return { ok: false, error: 'Ez nem a Szokáskövető mentésfájlja.' };
  }
  const sv = (raw as { schemaVersion?: unknown }).schemaVersion;
  if (typeof sv !== 'number' || !Number.isInteger(sv) || sv < 1) {
    return { ok: false, error: 'Ismeretlen sémaverziójú mentés, nem tölthető be.' };
  }
  if (sv > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `A mentés egy újabb appverzióval készült (sémaverzió: ${sv}, ez az app legfeljebb ${CURRENT_SCHEMA_VERSION}-t ismer). Frissítsd az appot, majd próbáld újra.`,
    };
  }
  const env = envelopeSchema.safeParse(raw);
  if (!env.success) {
    return { ok: false, error: 'A mentésfájl fejléce hiányos vagy hibás (pl. hiányzik az ellenőrzőösszeg).' };
  }
  const data = dataSchema.safeParse(env.data.data);
  if (!data.success) {
    const issue = data.error.issues[0];
    return { ok: false, error: `A mentésfájl tartalma hibás (${describePath(issue.path)}: ${issue.message}).` };
  }
  // Az ellenőrzőösszeg az eredeti (nem átalakított) adatokra vonatkozik.
  const originalData = env.data.data as BackupData;
  const checksum = await checksumOf(originalData);
  if (checksum !== env.data.checksum) {
    return { ok: false, error: 'Az ellenőrzőösszeg nem egyezik: a fájl sérült vagy kézzel módosították.' };
  }
  const counts = countRecords(originalData);
  for (const t of DATA_TABLES) {
    if ((env.data.counts[t] ?? 0) !== counts[t]) {
      return { ok: false, error: `A rekordszám nem egyezik (${TABLE_LABELS[t]}): a fájl hiányos.` };
    }
  }
  const migrated = migrateBackupData(originalData, sv);
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: env.data.appVersion,
    exportedAt: env.data.exportedAt,
    counts: countRecords(migrated),
    checksum: sv === CURRENT_SCHEMA_VERSION ? checksum : await checksumOf(migrated),
    data: migrated,
  };
  return {
    ok: true,
    file,
    preview: {
      counts: file.counts,
      total: totalRecords(file.counts),
      dateRange: dateRangeOf(migrated),
      exportedAt: env.data.exportedAt,
      appVersion: env.data.appVersion,
      schemaVersion: sv,
    },
  };
}
