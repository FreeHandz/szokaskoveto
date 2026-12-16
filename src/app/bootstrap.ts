// Indítási sorrend: adatbázis (szükség esetén migráció előtti pillanatképpel) →
// tartós tárhely → napi pillanatkép → kuka ürítése (30 nap) → automatikus mentés.
import { autoSaver } from '../backup/autosave';
import { ensureDailySnapshot } from '../backup/snapshots';
import { openAppDatabase } from '../db/db';
import { dedupeMetricsAndTags } from '../db/dedupe';
import { getSetting, purgeTrash, setLocal } from '../db/repo';
import { DEFAULT_DAY_BOUNDARY } from '../lib/day';
import { requestPersistence } from '../lib/storage';

export async function bootstrap(): Promise<void> {
  const db = await openAppDatabase();
  const persist = await requestPersistence();
  await setLocal('persistState', persist);
  const boundary = await getSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  autoSaver.setDayBoundary(boundary);
  await ensureDailySnapshot(db, new Date(), boundary);
  await purgeTrash();
  await db.transaction('rw', db.journalMetrics, db.tags, db.journalEntries, db.settings, () => dedupeMetricsAndTags(db));
  await autoSaver.init(db);

  // Függő mentés azonnali kiírása, ha a lap a háttérbe kerül vagy bezárul.
  const flush = () => autoSaver.flushPending();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
}
