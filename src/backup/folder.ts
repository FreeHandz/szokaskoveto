// Mentés a felhasználó által választott mappába (File System Access API, Chrome/Edge).
import { totalRecords, type BackupFile, serializeBackup } from './format';
import { parseBackupText, type ParseResult } from './validate';

export const LATEST = 'latest.json';
export const LATEST_TMP = 'latest.tmp.json';
export const DAILY_DIR = 'daily';
export const BLOCKED_DIR = 'blokkolt';
export const DAILY_KEEP = 90;
/** Ennél nagyobb arányú rekordszám-csökkenésnél a mentés nem írja felül a latest.json-t. */
export const BRAKE_RATIO = 0.2;

export function isFolderBackupSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function readTextFile(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
  try {
    const handle = await dir.getFileHandle(name);
    const file = await handle.getFile();
    return await file.text();
  } catch (e) {
    if ((e as DOMException)?.name === 'NotFoundError') return null;
    throw e;
  }
}

export async function writeTextFile(dir: FileSystemDirectoryHandle, name: string, text: string): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(text);
    await writable.close();
  } catch (e) {
    await writable.abort().catch(() => undefined);
    throw e;
  }
}

/** Írás, majd visszaolvasás és összevetés. Eltérésnél hibát dob. */
async function writeVerified(dir: FileSystemDirectoryHandle, name: string, text: string): Promise<void> {
  await writeTextFile(dir, name, text);
  const back = await readTextFile(dir, name);
  if (back !== text) throw new Error(`A(z) ${name} visszaolvasása nem egyezett az írt tartalommal.`);
}

export async function fileExists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/**
 * A mappában lévő legfrissebb érvényes mentés: latest.json, vagy ha az sérült,
 * a latest.tmp.json (egy megszakadt csere után).
 */
export async function readLatest(dir: FileSystemDirectoryHandle): Promise<(ParseResult & { name: string }) | null> {
  let firstError: (ParseResult & { name: string }) | null = null;
  for (const name of [LATEST, LATEST_TMP]) {
    const text = await readTextFile(dir, name);
    if (text === null) continue;
    const parsed = await parseBackupText(text);
    if (parsed.ok) return { ...parsed, name };
    firstError ??= { ...parsed, name };
  }
  return firstError;
}

export type LatestWriteResult =
  | { status: 'written' }
  | { status: 'blocked'; newTotal: number; previousTotal: number; savedAs: string };

/**
 * Biztonságos latest.json írás:
 * 1. biztonsági fék: ha az új mentés >20%-kal kevesebb rekordot tartalmaz, külön fájlba ment;
 * 2. latest.tmp.json írása és visszaolvasása;
 * 3. latest.json írása és visszaolvasása, végül a tmp törlése.
 */
export async function writeLatestSafely(
  dir: FileSystemDirectoryHandle,
  file: BackupFile,
  options: { force?: boolean; previousBlockedAs?: string } = {},
): Promise<LatestWriteResult> {
  const text = serializeBackup(file);
  const newTotal = totalRecords(file.counts);
  if (!options.force) {
    const previous = await readLatest(dir);
    if (previous?.ok) {
      const previousTotal = previous.preview.total;
      if (previousTotal > 0 && newTotal < previousTotal * (1 - BRAKE_RATIO)) {
        // Egy már blokkolt állapotban ugyanabba a külön fájlba írunk, hogy ne szaporodjanak.
        const blockedDir = await dir.getDirectoryHandle(BLOCKED_DIR, { create: true });
        const savedAs =
          options.previousBlockedAs?.replace(`${BLOCKED_DIR}/`, '') ??
          `latest-blokkolt-${file.exportedAt.replace(/[:.]/g, '-')}.json`;
        await writeVerified(blockedDir, savedAs, text);
        return { status: 'blocked', newTotal, previousTotal, savedAs: `${BLOCKED_DIR}/${savedAs}` };
      }
    }
  }
  await writeVerified(dir, LATEST_TMP, text);
  await writeVerified(dir, LATEST, text);
  await dir.removeEntry(LATEST_TMP).catch(() => undefined);
  return { status: 'written' };
}

export function dailyFileName(date: string): string {
  return `backup-${date}.json`;
}

const DAILY_RE = /^backup-(\d{4}-\d{2}-\d{2})\.json$/;

/** Napi mentés, ha az adott napra még nincs. Igazat ad, ha most készült. */
export async function writeDailyIfMissing(dir: FileSystemDirectoryHandle, file: BackupFile, date: string): Promise<boolean> {
  const daily = await dir.getDirectoryHandle(DAILY_DIR, { create: true });
  const name = dailyFileName(date);
  if (await fileExists(daily, name)) return false;
  await writeVerified(daily, name, serializeBackup(file));
  return true;
}

/**
 * Megtartási szabály: az utolsó 90 napi fájl megmarad, a régebbiekből havonta
 * a legkorábbi. Visszaadja a törlendő fájlneveket.
 */
export function selectDailyToDelete(names: string[], keep = DAILY_KEEP): string[] {
  const dated = names
    .map((n) => ({ name: n, date: DAILY_RE.exec(n)?.[1] }))
    .filter((x): x is { name: string; date: string } => !!x.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const older = dated.slice(keep);
  const keptMonths = new Set<string>();
  const toDelete: string[] = [];
  // A régebbieket időrendben haladva a hónap első fájlját tartjuk meg.
  for (const item of [...older].reverse()) {
    const month = item.date.slice(0, 7);
    if (keptMonths.has(month)) toDelete.push(item.name);
    else keptMonths.add(month);
  }
  return toDelete;
}

export async function listDirFiles(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  for await (const [name, handle] of dir.entries()) if (handle.kind === 'file') names.push(name);
  return names;
}

export async function pruneDaily(dir: FileSystemDirectoryHandle): Promise<number> {
  const daily = await dir.getDirectoryHandle(DAILY_DIR, { create: true });
  const toDelete = selectDailyToDelete(await listDirFiles(daily));
  for (const name of toDelete) await daily.removeEntry(name);
  return toDelete.length;
}

export interface FolderBackupEntry {
  path: string; // pl. latest.json vagy daily/backup-2026-12-16.json
  date: string | null;
}

export async function listFolderBackups(dir: FileSystemDirectoryHandle): Promise<FolderBackupEntry[]> {
  const out: FolderBackupEntry[] = [];
  if (await fileExists(dir, LATEST)) out.push({ path: LATEST, date: null });
  try {
    const daily = await dir.getDirectoryHandle(DAILY_DIR);
    const names = (await listDirFiles(daily)).filter((n) => DAILY_RE.test(n)).sort().reverse();
    for (const n of names) out.push({ path: `${DAILY_DIR}/${n}`, date: DAILY_RE.exec(n)![1] });
  } catch {
    // nincs daily mappa
  }
  return out;
}

export async function readFolderBackup(dir: FileSystemDirectoryHandle, path: string): Promise<ParseResult> {
  const parts = path.split('/');
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  const text = await readTextFile(d, parts[parts.length - 1]);
  if (text === null) return { ok: false, error: 'A fájl nem található a mappában.' };
  return parseBackupText(text);
}

export type PermissionState = 'granted' | 'prompt' | 'denied';

export async function queryPermission(dir: FileSystemDirectoryHandle): Promise<PermissionState> {
  if (!dir.queryPermission) return 'granted';
  return dir.queryPermission({ mode: 'readwrite' });
}

export async function requestPermission(dir: FileSystemDirectoryHandle): Promise<PermissionState> {
  if (!dir.requestPermission) return 'granted';
  return dir.requestPermission({ mode: 'readwrite' });
}
