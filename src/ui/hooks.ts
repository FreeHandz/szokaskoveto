import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { autoSaver } from '../backup/autosave';
import { getDb } from '../db/db';

/** Beállítás élő olvasása (a settings táblából). */
export function useSetting<T>(key: string, fallback: T): T {
  const value = useLiveQuery(async () => {
    const row = await getDb().settings.get(key);
    return row && !row.deletedAt ? (row.value as T) : undefined;
  }, [key]);
  return value === undefined ? fallback : value;
}

/** Helyi (nem mentett) állapot élő olvasása. */
export function useLocal<T>(key: string, fallback: T): T {
  const value = useLiveQuery(async () => (await getDb().localState.get(key))?.value as T | undefined, [key]);
  return value === undefined ? fallback : value;
}

export function useBackupStatus() {
  return useSyncExternalStore(autoSaver.subscribe, autoSaver.getStatus);
}

/** Percenként frissülő „most”, a nap határának követéséhez. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    const onVisible = () => document.visibilityState === 'visible' && setNow(new Date());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
  return now;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}
