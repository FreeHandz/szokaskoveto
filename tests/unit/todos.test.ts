import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDB } from '../../src/db/db';
import { listTrash } from '../../src/db/repo';
import { addTodo, arrangeGroup, deleteTodo, setTodoDone, updateTodo } from '../../src/db/todos';
import { completedPerDay, dueState, groupOf, groupTodos, pinnedByDue } from '../../src/features/todos/logic';
import { freshDb, todo } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

describe('teendők logikája', () => {
  const today = '2026-12-16';

  it('a mai és lejárt határidejű feladat a Ma csoportba kerül', () => {
    expect(groupOf(todo('a', { bucket: 'later', dueDate: '2026-12-16' }), today)).toBe('today');
    expect(groupOf(todo('b', { bucket: 'later', dueDate: '2026-12-10' }), today)).toBe('today');
    expect(groupOf(todo('c', { bucket: 'later', dueDate: '2026-12-20' }), today)).toBe('later');
    expect(groupOf(todo('d', { status: 'done', dueDate: '2026-12-10' }), today)).toBe('done');
    expect(pinnedByDue(todo('a', { bucket: 'later', dueDate: today }), today)).toBe(true);
    expect(dueState('2026-12-15', today)).toBe('overdue');
    expect(dueState(today, today)).toBe('today');
  });

  it('Kész csoport: a mai elvégzettek felül; a nap határa számít', () => {
    const todos = [
      todo('régi', { status: 'done', completedAt: '2026-12-14T10:00:00.000Z' }),
      // dec. 17. 02:30 budapesti idő = még dec. 16. logikai nap (határ 04:00)
      todo('éjjeli', { status: 'done', completedAt: '2026-12-17T01:30:00.000Z' }),
      todo('mai', { status: 'done', completedAt: '2026-12-16T09:00:00.000Z' }),
      todo('törölt', { status: 'done', completedAt: '2026-12-16T09:00:00.000Z', deletedAt: '2026-12-16T10:00:00.000Z' }),
      todo('nyitott2', { order: 2 }),
      todo('nyitott1', { order: 1 }),
    ];
    const g = groupTodos(todos, today, '04:00');
    expect(g.done.map((t) => t.title)).toEqual(['éjjeli', 'mai', 'régi']);
    expect(g.doneToday).toBe(2);
    expect(g.today.map((t) => t.title)).toEqual(['nyitott1', 'nyitott2']);
    expect(Object.fromEntries(completedPerDay(todos, '04:00'))).toEqual({ '2026-12-16': 2, '2026-12-14': 1 });
  });
});

describe('teendők adatbázisban', () => {
  it('felvétel a csoport tetejére, kipipálás visszavonással', async () => {
    const a = await addTodo('  Első ');
    const b = await addTodo('Második');
    expect(a.title).toBe('Első');
    expect(b.order).toBeLessThan(a.order);
    const undo = await setTodoDone(a.id, true);
    expect((await db.todos.get(a.id))?.status).toBe('done');
    expect((await db.todos.get(a.id))?.completedAt).not.toBeNull();
    await undo();
    expect(await db.todos.get(a.id)).toMatchObject({ status: 'open', completedAt: null });
  });

  it('törlés a Kukába, visszavonható', async () => {
    const a = await addTodo('Számla befizetése');
    const undo = await deleteTodo(a.id);
    expect((await listTrash()).map((t) => t.label)).toContain('Számla befizetése');
    await undo();
    expect((await db.todos.get(a.id))?.deletedAt).toBeNull();
  });

  it('húzás csoportok között: sorrend, csoport, Kész állapot', async () => {
    const a = await addTodo('A');
    const b = await addTodo('B', 'later');
    const c = await addTodo('C');
    await arrangeGroup('later', [a.id, b.id]);
    expect(await db.todos.get(a.id)).toMatchObject({ bucket: 'later', order: 0 });
    expect(await db.todos.get(b.id)).toMatchObject({ bucket: 'later', order: 1 });
    const undo = await arrangeGroup('done', [c.id]);
    expect((await db.todos.get(c.id))?.status).toBe('done');
    await undo();
    expect((await db.todos.get(c.id))?.status).toBe('open');
    await setTodoDone(c.id, true);
    await arrangeGroup('today', [c.id]);
    expect(await db.todos.get(c.id)).toMatchObject({ status: 'open', completedAt: null, bucket: 'today' });
  });

  it('szerkesztés: cím, határidő, prioritás', async () => {
    const a = await addTodo('Régi cím');
    await updateTodo(a.id, { title: 'Új cím', dueDate: '2026-12-20', priority: 'high' });
    expect(await db.todos.get(a.id)).toMatchObject({ title: 'Új cím', dueDate: '2026-12-20', priority: 'high' });
  });
});
