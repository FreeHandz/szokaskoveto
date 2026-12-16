import { beforeEach, describe, expect, it } from 'vitest';
import { AutoSaver, indicatorLevel } from '../../src/backup/autosave';
import { buildBackupFile, serializeBackup } from '../../src/backup/format';
import {
  LATEST,
  LATEST_TMP,
  readLatest,
  selectDailyToDelete,
  writeLatestSafely,
} from '../../src/backup/folder';
import { importBackup } from '../../src/backup/restore';
import { collectData } from '../../src/backup/snapshots';
import type { AppDB } from '../../src/db/db';
import { fillSample, freshDb, MemDir } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

const fileOf = async (d: AppDB) => buildBackupFile(await collectData(d), new Date());

describe('biztonságos fájlírás', () => {
  it('latest.json írása, a tmp a végén törlődik', async () => {
    await fillSample(db);
    const dir = new MemDir();
    const file = await fileOf(db);
    expect(await writeLatestSafely(dir.asHandle(), file)).toEqual({ status: 'written' });
    expect(dir.files.get(LATEST)).toBe(serializeBackup(file));
    expect(dir.files.has(LATEST_TMP)).toBe(false);
  });

  it('megszakadt írásnál a régi latest.json érintetlen marad', async () => {
    await fillSample(db);
    const dir = new MemDir();
    const first = await fileOf(db);
    await writeLatestSafely(dir.asHandle(), first);
    await db.todos.clear();
    dir.failWritesOn = LATEST_TMP;
    await expect(writeLatestSafely(dir.asHandle(), await fileOf(db))).rejects.toThrow();
    expect(dir.files.get(LATEST)).toBe(serializeBackup(first));
  });

  it('ha a latest.json sérült, a tmp-ből olvas', async () => {
    await fillSample(db);
    const dir = new MemDir();
    const file = await fileOf(db);
    dir.files.set(LATEST, serializeBackup(file).slice(0, 100));
    dir.files.set(LATEST_TMP, serializeBackup(file));
    const latest = await readLatest(dir.asHandle());
    expect(latest?.ok).toBe(true);
    expect(latest?.name).toBe(LATEST_TMP);
  });

  it('biztonsági fék: jelentősen kisebb adatbázis nem írja felül a latest.json-t', async () => {
    await fillSample(db, 10); // 27 rekord
    const dir = new MemDir();
    const good = await fileOf(db);
    await writeLatestSafely(dir.asHandle(), good);

    await db.habitEntries.clear(); // 7 rekord marad
    const result = await writeLatestSafely(dir.asHandle(), await fileOf(db));
    expect(result.status).toBe('blocked');
    if (result.status === 'blocked') {
      expect(result.previousTotal).toBe(25);
      expect(result.newTotal).toBe(5);
      expect(dir.dirs.get('blokkolt')?.files.size).toBe(1);
    }
    expect(dir.files.get(LATEST)).toBe(serializeBackup(good));

    // kifejezett jóváhagyással felülírható
    expect((await writeLatestSafely(dir.asHandle(), await fileOf(db), { force: true })).status).toBe('written');
  });

  it('20% alatti csökkenés nem fékez', async () => {
    await fillSample(db, 10);
    const dir = new MemDir();
    await writeLatestSafely(dir.asHandle(), await fileOf(db));
    const all = await db.habitEntries.toArray();
    await db.habitEntries.bulkDelete(all.slice(0, 4).map((e) => e.id)); // 25 → 21
    expect((await writeLatestSafely(dir.asHandle(), await fileOf(db))).status).toBe('written');
  });
});

describe('napi mentések megtartása', () => {
  it('az utolsó 90 marad, a régebbiekből havonta egy', () => {
    const names: string[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 200; i++) {
      names.push(`backup-${new Date(start + i * 86_400_000).toISOString().slice(0, 10)}.json`);
    }
    names.push('valami-mas.json');
    const toDelete = new Set(selectDailyToDelete(names));
    const kept = names.filter((n) => !toDelete.has(n) && n.startsWith('backup-'));
    const newest90 = [...names].filter((n) => n.startsWith('backup-')).sort().slice(-90);
    for (const n of newest90) expect(kept).toContain(n);
    const olderKept = kept.filter((n) => !newest90.includes(n));
    // jan., febr., márc., ápr. → havonta egy (a hónap első fájlja)
    expect(olderKept).toEqual([
      'backup-2026-01-01.json',
      'backup-2026-02-01.json',
      'backup-2026-03-01.json',
      'backup-2026-04-01.json',
    ]);
    expect(toDelete.has('valami-mas.json')).toBe(false);
  });
});

describe('automatikus mentés', () => {
  it('változás után ment, napi fájlt készít, és a fejléc zöld', async () => {
    const saver = new AutoSaver(10);
    await saver.init(db, { supported: true });
    const dir = new MemDir();
    await saver.useFolder(dir.asHandle());
    await fillSample(db, 3);
    await new Promise((r) => setTimeout(r, 60));
    await saver.flush();
    expect(dir.files.has(LATEST)).toBe(true);
    expect(dir.dirs.get('daily')?.files.size).toBe(1);
    expect(saver.status.lastSuccessAt).not.toBeNull();
    expect(indicatorLevel(saver.status)).toBe('green');
    saver.dispose();
  });

  it('böngészőadatok törlése után a mappából egy lépésben helyreáll', async () => {
    const saver = new AutoSaver(10);
    await saver.init(db, { supported: true });
    const dir = new MemDir();
    await saver.useFolder(dir.asHandle());
    await fillSample(db, 5);
    const original = await collectData(db);
    await saver.flush();
    saver.dispose();

    // „törölt böngésző”: új, üres adatbázis, ugyanaz a mappa
    const empty = await freshDb();
    const saver2 = new AutoSaver(10);
    await saver2.init(empty, { supported: true });
    const latest = await saver2.useFolder(dir.asHandle());
    expect(latest?.ok).toBe(true);
    if (latest?.ok) await importBackup(empty, latest.file, 'replace', 'before-restore');
    expect(await collectData(empty)).toEqual(original);
    saver2.dispose();
  });

  it('engedély nélkül sárga, sikertelen írásnál piros', async () => {
    const saver = new AutoSaver(10);
    await saver.init(db, { supported: true });
    const dir = new MemDir();
    dir.permission = 'prompt';
    await saver.useFolder(dir.asHandle());
    expect(indicatorLevel(saver.status)).toBe('yellow');
    await saver.resumePermission();
    expect(saver.status.folderState).toBe('granted');
    await fillSample(db, 1);
    dir.failWritesOn = LATEST_TMP;
    await saver.flush();
    expect(saver.status.lastError).toMatch(/nem sikerült/);
    expect(indicatorLevel(saver.status)).toBe('red');
    saver.dispose();
  });
});
