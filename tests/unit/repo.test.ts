import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDB } from '../../src/db/db';
import { seedDefaults } from '../../src/db/defaults';
import {
  createRecord,
  getSetting,
  isDatabaseEmpty,
  listTrash,
  purgeTrash,
  restoreFromTrash,
  setSetting,
  softDelete,
} from '../../src/db/repo';
import type { Todo } from '../../src/db/types';
import { freshDb } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

describe('kuka (soft delete)', () => {
  it('törlés kukába, listázás, visszaállítás', async () => {
    const t = await createRecord<Todo>('todos', {
      title: 'Teszt',
      status: 'open',
      bucket: 'today',
      dueDate: null,
      priority: 'normal',
      order: 0,
      completedAt: null,
    });
    await softDelete('todos', t.id);
    expect(await db.todos.count()).toBe(1); // nem törlődött véglegesen
    const trash = await listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ table: 'todos', key: t.id, label: 'Teszt' });
    await restoreFromTrash('todos', t.id);
    expect(await listTrash()).toHaveLength(0);
    expect((await db.todos.get(t.id))?.deletedAt).toBeNull();
  });

  it('30 napnál régebbi kukás rekordokat üríti, a többit nem', async () => {
    const base = { status: 'open', bucket: 'today', dueDate: null, priority: 'normal', order: 0, completedAt: null } as const;
    const old = await createRecord<Todo>('todos', { ...base, title: 'Régi' });
    const recent = await createRecord<Todo>('todos', { ...base, title: 'Friss' });
    await createRecord<Todo>('todos', { ...base, title: 'Élő' });
    await db.todos.update(old.id, { deletedAt: '2026-11-01T10:00:00.000Z' });
    await db.todos.update(recent.id, { deletedAt: '2026-12-10T10:00:00.000Z' });
    expect(await purgeTrash(new Date('2026-12-16T10:00:00Z'))).toBe(1);
    expect((await db.todos.toArray()).map((t) => t.title).sort()).toEqual(['Friss', 'Élő']);
  });
});

describe('beállítások és alapadatok', () => {
  it('beállítás írása és olvasása', async () => {
    expect(await getSetting('dayBoundary', '04:00')).toBe('04:00');
    await setSetting('dayBoundary', '05:30');
    expect(await getSetting('dayBoundary', '04:00')).toBe('05:30');
    await setSetting('dayBoundary', '03:00');
    expect(await db.settings.count()).toBe(1);
  });

  it('alapértelmezett skálák és címkék egyszer', async () => {
    expect(await isDatabaseEmpty()).toBe(true);
    await seedDefaults();
    await seedDefaults();
    expect(await db.journalMetrics.count()).toBe(8);
    expect(await db.tags.count()).toBe(9);
    const stress = await db.journalMetrics.filter((m) => m.name === 'Stressz').first();
    expect(stress?.invert).toBe(true);
    expect(await isDatabaseEmpty()).toBe(false);
  });
});
