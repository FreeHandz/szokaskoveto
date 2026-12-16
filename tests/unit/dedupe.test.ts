import { describe, expect, it } from 'vitest';
import { mergeData } from '../../src/backup/restore';
import { seedDefaults } from '../../src/db/defaults';
import { DATA_TABLES, type BackupData, type JournalEntry, type JournalMetric, type Tag } from '../../src/db/types';
import { freshDb } from './helpers';

const metric = (id: string, name: string, createdAt: string): JournalMetric => ({
  id, name, kind: 'evening', min: 1, max: 5, lowLabel: '', highLabel: '', invert: false, order: 0, archivedAt: null, createdAt, updatedAt: createdAt, deletedAt: null,
});
const tag = (id: string, name: string, createdAt: string): Tag => ({ id, name, group: '', archivedAt: null, createdAt, updatedAt: createdAt, deletedAt: null });
const entry = (date: string, ratings: Record<string, number>, tagIds: string[], updatedAt: string): JournalEntry => ({
  id: `e-${date}`, date, kind: 'evening', ratings, tagIds, text: '', bedTime: null, wakeTime: null, createdAt: updatedAt, updatedAt, deletedAt: null,
});
const emptyData = (): BackupData => Object.fromEntries(DATA_TABLES.map((t) => [t, []])) as unknown as BackupData;

describe('azonos nevű skálák és címkék összevonása szinkronkor', () => {
  it('a legrégebbi példány marad, az értékek és címkék átkerülnek rá, a többi a kukába kerül', async () => {
    const db = await freshDb();
    // „A” eszköz: régi, véletlen azonosítós alapértelmezések és egy kitöltött nap.
    await db.journalMetrics.bulkAdd([metric('a-mood', 'Hangulat', '2026-11-01T10:00:00Z'), metric('a-energy', 'Energia', '2026-11-01T10:00:00Z')]);
    await db.tags.add(tag('a-head', 'Fejfájás', '2026-11-01T10:00:00Z'));
    await db.journalEntries.add(entry('2026-11-02', { 'a-mood': 4 }, ['a-head'], '2026-11-02T20:00:00Z'));
    await db.settings.put({ key: 'dayScoreMetrics', value: ['a-mood'], id: 'dayScoreMetrics', createdAt: '', updatedAt: '2026-11-01T10:00:00Z', deletedAt: null } as never);

    // „B” eszköz adatai: ugyanazok a skálák más azonosítóval, később létrehozva; egy másik nap az ő skálájával.
    const b = emptyData();
    b.journalMetrics = [metric('b-mood', 'Hangulat', '2026-11-05T10:00:00Z'), metric('b-energy', 'energia ', '2026-11-05T10:00:00Z')];
    b.tags = [tag('b-head', 'Fejfájás', '2026-11-05T10:00:00Z')];
    b.journalEntries = [entry('2026-11-06', { 'b-mood': 2, 'b-energy': 3 }, ['b-head'], '2026-11-06T20:00:00Z')];
    b.settings = [{ key: 'dayScoreMetrics', value: ['b-mood', 'b-energy'], id: 'dayScoreMetrics', createdAt: '', updatedAt: '2026-11-06T10:00:00Z', deletedAt: null } as never];
    await mergeData(db, b);

    const live = (await db.journalMetrics.toArray()).filter((m) => !m.deletedAt).map((m) => m.id).sort();
    expect(live).toEqual(['a-energy', 'a-mood']);
    expect((await db.tags.toArray()).filter((t) => !t.deletedAt).map((t) => t.id)).toEqual(['a-head']);
    const e1 = (await db.journalEntries.get('e-2026-11-02'))!;
    const e2 = (await db.journalEntries.get('e-2026-11-06'))!;
    expect(e1.ratings).toEqual({ 'a-mood': 4 });
    expect(e2.ratings).toEqual({ 'a-mood': 2, 'a-energy': 3 });
    expect(e2.tagIds).toEqual(['a-head']);
    expect((await db.settings.get('dayScoreMetrics'))!.value).toEqual(['a-mood', 'a-energy']);

    // Egy újabb szinkron ugyanazzal az adattal nem hoz vissza duplikátumot (a kukába tett példány újabb).
    await mergeData(db, b);
    expect((await db.journalMetrics.toArray()).filter((m) => !m.deletedAt)).toHaveLength(2);
  });

  it('ha egy napon mindkét példányon van érték, a megtartotté marad', async () => {
    const db = await freshDb();
    await db.journalMetrics.bulkAdd([metric('x1', 'Hangulat', '2026-11-01T00:00:00Z'), metric('x2', 'Hangulat', '2026-11-02T00:00:00Z')]);
    await db.journalEntries.add(entry('2026-11-03', { x1: 3, x2: 5 }, [], '2026-11-03T00:00:00Z'));
    await mergeData(db, emptyData());
    expect((await db.journalEntries.get('e-2026-11-03'))!.ratings).toEqual({ x1: 3 });
  });

  it('az alapértelmezések rögzített azonosítóval jönnek létre, így két új eszköz egybeesik', async () => {
    const db = await freshDb();
    await seedDefaults();
    const ids = (await db.journalMetrics.toArray()).map((m) => m.id);
    expect(ids).toContain('default-metric-1');
    expect((await db.tags.toArray()).map((t) => t.id)).toContain('default-tag-1');
  });
});
