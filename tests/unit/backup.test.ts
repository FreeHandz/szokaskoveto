import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDB } from '../../src/db/db';
import { buildBackupFile, emptyData, serializeBackup } from '../../src/backup/format';
import { importBackup, mergeData, restoreSnapshot } from '../../src/backup/restore';
import { collectData, ensureDailySnapshot, listSnapshots, MAX_SNAPSHOTS, takeSnapshot } from '../../src/backup/snapshots';
import { parseBackupText } from '../../src/backup/validate';
import { CURRENT_SCHEMA_VERSION } from '../../src/db/schema';
import { entry, fillSample, freshDb, habit, todo } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

async function exportText(d: AppDB) {
  return serializeBackup(await buildBackupFile(await collectData(d), new Date()));
}

describe('export → üres adatbázis → import (körkörös teszt)', () => {
  it('rekordról rekordra azonos', async () => {
    await fillSample(db);
    await db.todos.update((await db.todos.toArray())[0].id, { deletedAt: new Date().toISOString() });
    const before = await collectData(db);
    const text = await exportText(db);

    const empty = await freshDb();
    const parsed = await parseBackupText(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.preview.total).toBe(2 + 20 + 2 + 1);
    expect(parsed.preview.dateRange?.from).toBe('2026-11-01');
    await importBackup(empty, parsed.file, 'replace');
    const after = await collectData(empty);
    for (const t of Object.keys(before) as (keyof typeof before)[]) {
      const sort = (rows: { id: string }[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
      expect(sort(after[t] as { id: string }[])).toEqual(sort(before[t] as { id: string }[]));
    }
  });
});

describe('hibás fájlok importja semmit nem módosít', () => {
  async function expectRejected(text: string, messagePart: RegExp) {
    await fillSample(db);
    const before = await collectData(db);
    const result = await parseBackupText(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(messagePart);
    expect(await collectData(db)).toEqual(before);
  }

  it('csonka fájl', async () => {
    const other = await freshDb();
    await fillSample(other);
    const text = await exportText(other);
    db = await freshDb();
    await expectRejected(text.slice(0, Math.floor(text.length / 2)), /sérült vagy csonka/);
  });

  it('sérült tartalom (rossz ellenőrzőösszeg)', async () => {
    const other = await freshDb();
    await fillSample(other);
    const text = (await exportText(other)).replace('Bevásárlás', 'Bevasarlas');
    db = await freshDb();
    await expectRejected(text, /ellenőrzőösszeg/);
  });

  it('ismeretlen (újabb) sémaverzió', async () => {
    const file = await buildBackupFile(await collectData(db), new Date());
    const text = JSON.stringify({ ...file, schemaVersion: CURRENT_SCHEMA_VERSION + 1 });
    await expectRejected(text, /újabb appverzióval/);
  });

  it('nem mentésfájl', async () => {
    await expectRejected('{"hello": 1}', /nem a Szokáskövető/);
  });

  it('hibás rekord', async () => {
    const other = await freshDb();
    await fillSample(other);
    const file = await buildBackupFile(await collectData(other), new Date());
    (file.data.habitEntries[0] as { date: string }).date = '2026/11/01';
    db = await freshDb();
    await expectRejected(JSON.stringify(file), /Szokásbejegyzések, 1\. rekord/);
  });

  it('hiányzó rekord (rekordszám-eltérés)', async () => {
    const other = await freshDb();
    await fillSample(other);
    const file = await buildBackupFile(await collectData(other), new Date());
    file.data.todos.pop();
    // az ellenőrzőösszeg is elromlik, de előbb az fog jelezni
    db = await freshDb();
    await expectRejected(JSON.stringify(file), /ellenőrzőösszeg|rekordszám/);
  });
});

describe('pillanatképek', () => {
  it('import előtt pillanatkép készül, és visszatölthető', async () => {
    await fillSample(db);
    const original = await collectData(db);

    const otherData = emptyData();
    otherData.todos.push(todo('Egyetlen'));
    const parsed = await parseBackupText(serializeBackup(await buildBackupFile(otherData, new Date())));
    if (!parsed.ok) throw new Error(parsed.error);
    const { snapshotId } = await importBackup(db, parsed.file, 'replace');
    expect(await db.todos.count()).toBe(1);

    const snaps = await listSnapshots(db);
    expect(snaps[0].id).toBe(snapshotId);
    expect(snaps[0].reason).toBe('before-import');

    await restoreSnapshot(db, snapshotId);
    expect(await collectData(db)).toEqual(original);
    // a visszaállítás előtt is készült pillanatkép
    expect((await listSnapshots(db))[0].reason).toBe('before-restore');
  });

  it('legfeljebb 30 marad meg', async () => {
    await fillSample(db, 1);
    for (let i = 0; i < MAX_SNAPSHOTS + 5; i++) await takeSnapshot(db, 'manual', new Date(Date.UTC(2026, 0, 1, 0, i)));
    const snaps = await listSnapshots(db);
    expect(snaps).toHaveLength(MAX_SNAPSHOTS);
    expect(snaps[0].takenAt).toBe(new Date(Date.UTC(2026, 0, 1, 0, MAX_SNAPSHOTS + 4)).toISOString());
  });

  it('napi pillanatkép naponta egyszer, üres adatbázisról nem', async () => {
    expect(await ensureDailySnapshot(db, new Date('2026-12-16T10:00:00Z'))).toBeNull();
    await fillSample(db, 1);
    expect(await ensureDailySnapshot(db, new Date('2026-12-16T10:00:00Z'))).not.toBeNull();
    expect(await ensureDailySnapshot(db, new Date('2026-12-16T20:00:00Z'))).toBeNull();
    expect(await ensureDailySnapshot(db, new Date('2026-12-17T10:00:00Z'))).not.toBeNull();
  });

  it('sérült pillanatképet nem tölt vissza', async () => {
    await fillSample(db, 2);
    const snap = await takeSnapshot(db, 'manual');
    await db.snapshots.update(snap.id, { checksum: '0'.repeat(64) });
    const before = await collectData(db);
    await expect(restoreSnapshot(db, snap.id)).rejects.toThrow(/sérült/);
    expect(await collectData(db)).toEqual(before);
  });
});

describe('egyesítés', () => {
  it('rekordonként az újabb updatedAt nyer, az egyedi kulcsot is figyelembe veszi', async () => {
    const h = habit({ updatedAt: '2026-12-01T10:00:00.000Z' });
    await db.habits.add(h);
    const e1 = entry(h.id, '2026-12-01', 1, { updatedAt: '2026-12-01T10:00:00.000Z' });
    const e2 = entry(h.id, '2026-12-02', 0, { updatedAt: '2026-12-02T10:00:00.000Z' });
    await db.habitEntries.bulkAdd([e1, e2]);

    const data = await collectData(db);
    data.habits = [{ ...h, name: 'Edzés (új)', updatedAt: '2026-12-05T10:00:00.000Z' }];
    // ugyanarra a napra másik id-val, újabb → nyer és lecseréli
    const e1b = entry(h.id, '2026-12-01', 0, { updatedAt: '2026-12-03T10:00:00.000Z' });
    // ugyanarra a napra másik id-val, régebbi → nem nyer
    const e2b = entry(h.id, '2026-12-02', 1, { updatedAt: '2026-12-01T00:00:00.000Z' });
    const e3 = entry(h.id, '2026-12-03', 1);
    data.habitEntries = [e1b, e2b, e3];

    const stats = await mergeData(db, data);
    expect(stats).toEqual({ added: 1, updated: 2, unchanged: 1 + 0 });
    expect((await db.habits.get(h.id))?.name).toBe('Edzés (új)');
    const entries = await db.habitEntries.orderBy('date').toArray();
    expect(entries.map((e) => [e.date, e.value, e.id])).toEqual([
      ['2026-12-01', 0, e1b.id],
      ['2026-12-02', 0, e2.id],
      ['2026-12-03', 1, e3.id],
    ]);
  });
});
