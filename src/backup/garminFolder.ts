// A garmin/ mappa beolvasása (a helyi garmin_sync.py ide írja a napi fájlokat).
// A szkript hibája soha nem akadályozza az appot: minden hiba csak állapotként jelenik meg.
import { z } from 'zod';
import { getLocal, setLocal } from '../db/repo';
import { writeHealth, type HealthWrite } from '../db/healthImport';
import { HEALTH_FIELDS, type HealthField } from '../features/health/fields';
import { isDateString, parseHHmm } from '../lib/day';

export const GARMIN_DIR = 'garmin';
export const STATUS_FILE = '_status.json';
export const STALE_DAYS = 2;

const num = z.number().finite().nullable().optional();
const time = z.string().nullable().optional();
const dayFileSchema = z.object({
  date: z.string(),
  fetchedAt: z.string().optional(),
  sleepMinutes: num,
  sleepScore: num,
  bedTime: time,
  wakeTime: time,
  restingHr: num,
  hrv: num,
  avgStress: num,
  bodyBatteryMax: num,
  steps: num,
});

const statusSchema = z.object({
  lastSuccessAt: z.string().nullable().optional(),
  lastAttemptAt: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  version: z.string().optional(),
});

export interface GarminStatus {
  /** Van-e egyáltalán garmin/ mappa (különben a funkció nincs használatban). */
  present: boolean;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  error: string | null;
  /** Az app utolsó beolvasása. */
  checkedAt: string;
  importedDays: number;
  /** Hibás fájlok (név: hiba). */
  badFiles: string[];
}

type Seen = Record<string, string>; // fájlnév → fetchedAt (vagy tartalom-hossz), hogy csak az újat olvassuk be

async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch {
    return null;
  }
}

/** Egy napi fájl → egészség-mezők (érvénytelen értékek kihagyva). */
export function dayFileToWrite(raw: unknown): HealthWrite | null {
  const p = dayFileSchema.safeParse(raw);
  if (!p.success || !isDateString(p.data.date)) return null;
  const values: HealthWrite['values'] = {};
  for (const f of HEALTH_FIELDS) {
    const v = p.data[f.key as keyof typeof p.data];
    if (v === null || v === undefined) continue;
    if (f.kind === 'time') {
      if (typeof v === 'string' && parseHHmm(v) !== null) values[f.key as HealthField] = v;
    } else if (typeof v === 'number') {
      const n = Math.round(v);
      if ((f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max)) values[f.key as HealthField] = n;
    }
  }
  return { date: p.data.date, values };
}

/** Beolvassa az új vagy megváltozott napi fájlokat, és „auto” forrásként importálja őket. */
export async function syncGarminFolder(root: FileSystemDirectoryHandle, now = new Date()): Promise<GarminStatus> {
  const status: GarminStatus = {
    present: false,
    lastSuccessAt: null,
    lastAttemptAt: null,
    error: null,
    checkedAt: now.toISOString(),
    importedDays: 0,
    badFiles: [],
  };
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await root.getDirectoryHandle(GARMIN_DIR);
  } catch {
    return status; // nincs garmin/ mappa: a szinkron nincs használatban
  }
  status.present = true;
  const seen = await getLocal<Seen>('garminSeen', {});
  const writes: HealthWrite[] = [];
  const nextSeen: Seen = { ...seen };
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file' || !/^\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue;
    const text = await readText(dir, name);
    if (text === null) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      status.badFiles.push(name);
      continue;
    }
    const stamp = (parsed as { fetchedAt?: string }).fetchedAt ?? `len:${text.length}`;
    if (seen[name] === stamp) continue;
    const w = dayFileToWrite(parsed);
    if (!w) {
      status.badFiles.push(name);
      continue;
    }
    writes.push(w);
    nextSeen[name] = stamp;
  }
  if (writes.length) {
    const r = await writeHealth(writes, 'auto');
    status.importedDays = r.days;
  }
  await setLocal('garminSeen', nextSeen);

  const st = await readText(dir, STATUS_FILE);
  if (st) {
    try {
      const s = statusSchema.parse(JSON.parse(st));
      status.lastSuccessAt = s.lastSuccessAt ?? null;
      status.lastAttemptAt = s.lastAttemptAt ?? null;
      status.error = s.error ?? null;
    } catch {
      status.error = 'A _status.json nem olvasható.';
    }
  }
  return status;
}

/** Figyelmeztetni kell-e: a szkript hibát jelzett, vagy 2 napnál régebben futott sikeresen. */
export function garminNeedsAttention(s: GarminStatus | null, now = new Date()): boolean {
  if (!s?.present) return false;
  if (s.error) return true;
  if (!s.lastSuccessAt) return true;
  return now.getTime() - Date.parse(s.lastSuccessAt) > STALE_DAYS * 86_400_000;
}
