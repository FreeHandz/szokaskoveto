// Automatikus mentés mappába: minden változás után legfeljebb 5 mp-cel felülírja a
// latest.json-t, és naponta egyszer napi fájlt készít. Állapotát a fejléc jelzője mutatja.
import type { AppDB } from '../db/db';
import { logicalDate } from '../lib/day';
import { buildBackupFile } from './format';
import {
  isFolderBackupSupported,
  pruneDaily,
  queryPermission,
  readLatest,
  requestPermission,
  writeDailyIfMissing,
  writeLatestSafely,
} from './folder';
import { collectData } from './snapshots';

export const SAVE_DELAY_MS = 5000;
export const STALE_DAYS = 7;

export type FolderState = 'unsupported' | 'none' | 'granted' | 'prompt' | 'denied';

export interface BackupStatus {
  folderState: FolderState;
  folderName: string | null;
  lastSuccessAt: string | null;
  lastExternalBackupAt: string | null;
  lastError: string | null;
  blocked: { newTotal: number; previousTotal: number; savedAs: string; at: string } | null;
  pending: boolean;
  saving: boolean;
}

export type IndicatorLevel = 'green' | 'yellow' | 'red';

export function indicatorLevel(s: BackupStatus, now = new Date()): IndicatorLevel {
  if (s.lastError || s.blocked) return 'red';
  if (s.folderState === 'granted') return 'green';
  if (s.folderState === 'prompt' || s.folderState === 'denied') return 'yellow';
  return isStale(s.lastExternalBackupAt, now) ? 'yellow' : 'green';
}

export function isStale(lastExternalBackupAt: string | null, now = new Date()): boolean {
  if (!lastExternalBackupAt) return true;
  return now.getTime() - Date.parse(lastExternalBackupAt) > STALE_DAYS * 86_400_000;
}

type Listener = () => void;

export class AutoSaver {
  private db: AppDB | null = null;
  private dir: FileSystemDirectoryHandle | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private listeners = new Set<Listener>();
  private unsubscribe: (() => void) | null = null;
  private dayBoundary = '04:00';
  status: BackupStatus = {
    folderState: 'none',
    folderName: null,
    lastSuccessAt: null,
    lastExternalBackupAt: null,
    lastError: null,
    blocked: null,
    pending: false,
    saving: false,
  };

  constructor(private readonly delayMs = SAVE_DELAY_MS) {}

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getStatus = () => this.status;

  private set(patch: Partial<BackupStatus>) {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l();
  }

  setDayBoundary(boundary: string) {
    this.dayBoundary = boundary;
  }

  async init(db: AppDB, options: { supported?: boolean } = {}) {
    this.db = db;
    const supported = options.supported ?? isFolderBackupSupported();
    const local = async <T>(key: string) => (await db.localState.get(key))?.value as T | undefined;
    const handle = await local<FileSystemDirectoryHandle>('backupDirHandle');
    this.set({
      lastSuccessAt: (await local<string>('lastFolderBackupAt')) ?? null,
      lastExternalBackupAt: (await local<string>('lastExternalBackupAt')) ?? null,
    });
    if (!supported) {
      this.set({ folderState: 'unsupported' });
    } else if (handle) {
      this.dir = handle;
      const perm = await queryPermission(handle).catch(() => 'prompt' as const);
      this.set({ folderState: perm, folderName: handle.name });
    }
    this.unsubscribe?.();
    this.unsubscribe = db.onDataChange(() => this.schedule());
    if (this.status.folderState === 'granted') this.schedule(0);
  }

  dispose() {
    this.unsubscribe?.();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Mentés ütemezése; a már ütemezett mentést nem tolja ki (legfeljebb 5 mp késés). */
  schedule(delay = this.delayMs) {
    if (this.status.folderState !== 'granted') return;
    if (!this.status.pending) this.set({ pending: true });
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  /** Függő mentés azonnali végrehajtása (pl. az oldal elrejtésekor). */
  flushPending() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      void this.flush();
    }
  }

  async flush(options: { force?: boolean } = {}): Promise<void> {
    if (this.running) {
      await this.running;
    }
    this.running = this.doFlush(options).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async doFlush({ force = false }: { force?: boolean }) {
    const db = this.db;
    const dir = this.dir;
    if (!db || !dir || this.status.folderState !== 'granted') return;
    this.set({ saving: true, pending: false });
    try {
      const now = new Date();
      const file = await buildBackupFile(await collectData(db), now);
      const result = await writeLatestSafely(dir, file, { force, previousBlockedAs: this.status.blocked?.savedAs });
      if (result.status === 'blocked') {
        const at = this.status.blocked?.at ?? now.toISOString();
        this.set({
          blocked: { newTotal: result.newTotal, previousTotal: result.previousTotal, savedAs: result.savedAs, at },
          saving: false,
          lastError: null,
        });
        return;
      }
      await writeDailyIfMissing(dir, file, logicalDate(now, this.dayBoundary));
      await pruneDaily(dir);
      const at = now.toISOString();
      await db.localState.bulkPut([
        { key: 'lastFolderBackupAt', value: at },
        { key: 'lastExternalBackupAt', value: at },
      ]);
      this.set({ lastSuccessAt: at, lastExternalBackupAt: at, lastError: null, blocked: null, saving: false });
    } catch (e) {
      const err = e as DOMException;
      if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') {
        this.set({ folderState: 'prompt', saving: false });
      } else if (err?.name === 'NotFoundError') {
        this.set({ lastError: 'A mentési mappa nem található (áthelyezték vagy törölték). Válaszd ki újra.', saving: false });
      } else {
        this.set({ lastError: `A mentés nem sikerült: ${err?.message ?? String(e)}`, saving: false });
      }
    }
  }

  /** Mappa kiválasztása (kattintásra). Visszaadja a mappában talált korábbi mentést, ha van. */
  async pickFolder() {
    const db = this.db;
    if (!db) throw new Error('Nincs adatbázis.');
    const handle = await window.showDirectoryPicker({ id: 'szokaskoveto-mentes', mode: 'readwrite', startIn: 'documents' });
    return this.useFolder(handle);
  }

  async useFolder(handle: FileSystemDirectoryHandle) {
    const db = this.db!;
    await db.localState.put({ key: 'backupDirHandle', value: handle });
    this.dir = handle;
    const perm = await queryPermission(handle);
    this.set({ folderState: perm, folderName: handle.name, lastError: null, blocked: null });
    return readLatest(handle);
  }

  /** „Mentés folytatása”: engedély újrakérése (csak felhasználói kattintásra működik). */
  async resumePermission(): Promise<boolean> {
    if (!this.dir) return false;
    const perm = await requestPermission(this.dir);
    this.set({ folderState: perm });
    if (perm === 'granted') await this.flush();
    return perm === 'granted';
  }

  async forgetFolder() {
    await this.db?.localState.delete('backupDirHandle');
    this.dir = null;
    this.set({ folderState: isFolderBackupSupported() ? 'none' : 'unsupported', folderName: null, lastError: null, blocked: null });
  }

  /** A biztonsági fék feloldása: a kisebb adatbázis mégis felülírja a latest.json-t. */
  async overrideBrake() {
    await this.flush({ force: true });
  }

  getFolder(): FileSystemDirectoryHandle | null {
    return this.status.folderState === 'granted' ? this.dir : null;
  }

  async recordExport() {
    const at = new Date().toISOString();
    await this.db?.localState.put({ key: 'lastExternalBackupAt', value: at });
    this.set({ lastExternalBackupAt: at });
  }
}

export const autoSaver = new AutoSaver();
