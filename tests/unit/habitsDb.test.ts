import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDB } from '../../src/db/db';
import {
  adjustEntry,
  createHabit,
  defaultHabitInput,
  reorderHabits,
  setEntry,
  setEntryValue,
  setHabitArchived,
  startTimer,
  stopTimer,
} from '../../src/db/habits';
import { freshDb } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

const live = async () => (await db.habitEntries.toArray()).filter((e) => !e.deletedAt);

describe('bejegyzések', () => {
  it('bejelölés, visszavonás, újra bejelölés ugyanarra a napra', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Edzés' });
    const undo = await setEntryValue(h.id, '2026-12-16', 1);
    expect((await live()).map((e) => e.value)).toEqual([1]);
    await undo();
    expect(await live()).toHaveLength(0);
    // az egyedi kulcs a kukás rekordot éleszti fel
    await setEntryValue(h.id, '2026-12-16', 1);
    expect(await db.habitEntries.count()).toBe(1);
    expect((await live())[0].value).toBe(1);
  });

  it('léptetés lépésközzel, nem megy nulla alá, a visszavonás a korábbi értéket adja', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Víz', type: 'quantity', step: 0.25, unit: 'l' });
    await adjustEntry(h.id, '2026-12-16', 0.25);
    await adjustEntry(h.id, '2026-12-16', 0.25);
    const undo = await adjustEntry(h.id, '2026-12-16', 0.1);
    expect((await live())[0].value).toBe(0.6);
    await undo();
    expect((await live())[0].value).toBe(0.5);
    await adjustEntry(h.id, '2026-12-16', -5);
    expect((await live())[0].value).toBe(0);
  });

  it('megjegyzés és pontos érték', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Víz', type: 'quantity' });
    await setEntry(h.id, '2026-12-15', 1.75, '  edzés után  ');
    expect((await live())[0]).toMatchObject({ value: 1.75, note: 'edzés után', date: '2026-12-15' });
  });
});

describe('stopper', () => {
  it('leállításkor az eltelt idő hozzáadódik, a stopper törlődik; újratöltés-biztos', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Zongora', type: 'duration' });
    await setEntryValue(h.id, '2026-12-16', 600);
    const start = new Date('2026-12-16T10:00:00Z');
    await startTimer(h.id, '2026-12-16', start);
    await startTimer(h.id, '2026-12-16', start); // második indítás nem hoz létre újat
    const timers = await db.timers.toArray();
    expect(timers).toHaveLength(1);
    // „újratöltés”: a stopper csak az adatbázisban él, startedAt alapján számol
    const { seconds, undo } = await stopTimer(timers[0].id, new Date('2026-12-16T10:25:30Z'));
    expect(seconds).toBe(1530);
    expect((await live())[0].value).toBe(2130);
    expect(await db.timers.count()).toBe(0);
    await undo();
    expect((await live())[0].value).toBe(600);
    expect(await db.timers.count()).toBe(1);
  });
});

describe('szokások', () => {
  it('sorrend, archiválás', async () => {
    const a = await createHabit({ ...defaultHabitInput(), name: 'A' });
    const b = await createHabit({ ...defaultHabitInput(), name: 'B' });
    expect([a.order, b.order]).toEqual([0, 1]);
    await reorderHabits([b.id, a.id]);
    expect((await db.habits.orderBy('order').toArray()).map((h) => h.name)).toEqual(['B', 'A']);
    const undo = await setHabitArchived(a.id, true);
    expect((await db.habits.get(a.id))?.archivedAt).not.toBeNull();
    await undo();
    expect((await db.habits.get(a.id))?.archivedAt).toBeNull();
  });
});
