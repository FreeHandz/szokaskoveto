// A szinkron beállításai (csak ezen az eszközön, a mentésekbe nem kerülnek), állapota és ütemezése.
import { useEffect } from 'react';
import { getDb } from '../db/db';
import { getLocal, setLocal } from '../db/repo';
import { useLocal } from '../ui/hooks';
import { docStore, firestoreBackend } from './firestoreStore';
import { githubStore, type RemoteStore } from './github';
import { currentGoogleUser } from './googleAuth';
import { syncOnce, type SyncResult } from './sync';

export type SyncProvider = 'google' | 'github';

export interface SyncConfig {
  /** Hiányzik a korábbi (csak GitHubos) beállításoknál. */
  provider?: SyncProvider;
  repo: string;
  token: string;
  /** Google: a bejelentkezett fiók (megjelenítéshez és ellenőrzéshez). */
  uid?: string;
  email?: string | null;
  passphrase: string | null;
  device: string;
  /** Megtörtént-e már az első egyesítés ezen az eszközön. */
  joined: boolean;
}

export interface SyncStatus {
  lastSyncAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  lastResult: { added: number; updated: number; pushed: boolean } | null;
  running: boolean;
}

export const EMPTY_STATUS: SyncStatus = { lastSyncAt: null, lastAttemptAt: null, lastError: null, lastResult: null, running: false };

export function defaultDeviceName(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const kind = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'Böngésző';
  return `${kind}-${Math.random().toString(36).slice(2, 6)}`;
}

let running: Promise<SyncResult | null> | null = null;
let storeFactory: (cfg: SyncConfig) => Promise<RemoteStore> = async (cfg) => {
  if (cfg.provider !== 'google') return githubStore({ repo: cfg.repo, token: cfg.token });
  const user = await currentGoogleUser();
  if (!user) throw new Error('Nem vagy bejelentkezve a Google-fiókoddal ezen az eszközön. Jelentkezz be újra a Szinkron beállításainál.');
  if (cfg.uid && user.uid !== cfg.uid) throw new Error('Másik Google-fiókkal vagy bejelentkezve, mint amivel a szinkront beállítottad.');
  return docStore(await firestoreBackend(user.uid), () => cfg.device);
};

/** Csak teszteknek: saját tároló a GitHub helyett. */
export function setStoreFactory(f: (cfg: SyncConfig) => Promise<RemoteStore>) {
  storeFactory = f;
}

async function setStatus(patch: Partial<SyncStatus>) {
  const cur = await getLocal<SyncStatus>('syncStatus', EMPTY_STATUS);
  await setLocal('syncStatus', { ...cur, ...patch });
}

/** Egy szinkron futtatása; ha már fut egy, azt várja meg. Hiba esetén nem dob, csak az állapotba írja. */
export function runSync(): Promise<SyncResult | null> {
  if (running) return running;
  running = (async () => {
    const cfg = await getLocal<SyncConfig | null>('syncConfig', null);
    if (!cfg) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await setStatus({ lastError: 'Nincs internetkapcsolat; a szinkron automatikusan folytatódik, ha lesz.' });
      return null;
    }
    const at = new Date().toISOString();
    await setStatus({ running: true, lastAttemptAt: at });
    try {
      const r = await syncOnce(getDb(), await storeFactory(cfg), { passphrase: cfg.passphrase, device: cfg.device, joined: cfg.joined });
      if (!cfg.joined) await setLocal('syncConfig', { ...cfg, joined: true });
      await setStatus({
        running: false,
        lastSyncAt: new Date().toISOString(),
        lastError: null,
        lastResult: { added: r.merged?.added ?? 0, updated: r.merged?.updated ?? 0, pushed: r.pushed },
      });
      return r;
    } catch (e) {
      await setStatus({ running: false, lastError: describeError(e) });
      return null;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** A Firebase hibakódjainak érthető magyarázata. */
export function describeError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return 'A Firebase elutasította a hozzáférést: ellenőrizd a Firestore biztonsági szabályait, vagy jelentkezz be újra.';
  if (code === 'unavailable') return 'A szinkronszerver átmenetileg nem érhető el; később újra próbálom.';
  if (code === 'not-found' || code === 'failed-precondition') return 'A Firestore-adatbázis még nincs létrehozva a Firebase-projektben.';
  if (code === 'unauthenticated') return 'Lejárt a Google-bejelentkezés. Jelentkezz be újra a Szinkron beállításainál.';
  return e instanceof Error ? e.message : String(e);
}

const DEBOUNCE_MS = 15_000;
const INTERVAL_MS = 5 * 60_000;

/** Automatikus szinkron: induláskor, előtérbe kerüléskor, hálózat visszatértekor, módosítás után 15 mp-cel és 5 percenként. */
export function useAutoSync() {
  const cfg = useLocal<SyncConfig | null>('syncConfig', null);
  const enabled = !!cfg;
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void runSync(), DEBOUNCE_MS);
    };
    void runSync();
    const unsub = getDb().onDataChange(() => {
      // A szinkron saját írásai nem indítanak újabb kört.
      if (!running) soon();
    });
    const onVisible = () => document.visibilityState === 'visible' && void runSync();
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && timer) {
        clearTimeout(timer);
        timer = null;
        void runSync();
      }
    };
    const onOnline = () => void runSync();
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => void runSync(), INTERVAL_MS);
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('online', onOnline);
    };
  }, [enabled]);
}
