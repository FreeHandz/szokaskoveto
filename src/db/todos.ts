// Teendők adatelérése. Minden módosítás visszavonó függvényt ad (5 mp-es „Visszavonás”).
import { getDb } from './db';
import type { Undo } from './habits';
import { baseFields, nowIso } from './repo';
import { nextDue } from '../features/todos/logic';
import type { Todo } from './types';

/** Új feladat a csoport tetejére. */
export async function addTodo(title: string, bucket: Todo['bucket'] = 'today', extra: Partial<Pick<Todo, 'dueDate' | 'priority'>> = {}): Promise<Todo> {
  const db = getDb();
  return db.transaction('rw', db.todos, async () => {
    const open = (await db.todos.where('status').equals('open').toArray()).filter((t) => !t.deletedAt && t.bucket === bucket);
    const order = Math.min(1, ...open.map((t) => t.order)) - 1;
    const todo: Todo = {
      ...baseFields(),
      title: title.trim(),
      status: 'open',
      bucket,
      dueDate: extra.dueDate ?? null,
      priority: extra.priority ?? 'normal',
      order,
      completedAt: null,
    };
    await db.todos.add(todo);
    return todo;
  });
}

async function patchWithUndo(id: string, patch: Partial<Todo>): Promise<Undo> {
  const db = getDb();
  const before = await db.todos.get(id);
  await db.todos.update(id, { ...patch, updatedAt: nowIso() });
  return async () => {
    if (before) await db.todos.put({ ...before, updatedAt: nowIso() });
  };
}

/**
 * Kész / visszanyitás. Ismétlődő feladatnál a kész jelöléskor létrejön a következő példány
 * (egyszer: újbóli pipálás nem duplikál); a visszavonás ezt is eltávolítja.
 */
export async function setTodoDone(id: string, done: boolean, today?: string): Promise<Undo> {
  const db = getDb();
  const before = await db.todos.get(id);
  let spawned: Todo | null = null;
  await db.transaction('rw', db.todos, async () => {
    const patch: Partial<Todo> = done ? { status: 'done', completedAt: nowIso() } : { status: 'open', completedAt: null };
    if (done && before?.repeat) {
      const existing = before.spawnedId ? await db.todos.get(before.spawnedId) : undefined;
      if (!existing || existing.deletedAt) {
        const day = today ?? new Date().toISOString().slice(0, 10);
        spawned = {
          ...baseFields(),
          title: before.title,
          status: 'open',
          bucket: 'later',
          dueDate: nextDue(before.dueDate, day, before.repeat),
          priority: before.priority,
          order: before.order,
          completedAt: null,
          repeat: before.repeat,
          energy: before.energy ?? null,
          spawnedId: null,
        };
        await db.todos.add(spawned);
        patch.spawnedId = spawned.id;
      }
    }
    await db.todos.update(id, { ...patch, updatedAt: nowIso() });
  });
  return async () => {
    if (spawned) await db.todos.delete(spawned.id);
    if (before) await db.todos.put({ ...before, updatedAt: nowIso() });
  };
}

export function updateTodo(id: string, patch: Partial<Pick<Todo, 'title' | 'dueDate' | 'priority' | 'bucket' | 'repeat' | 'energy'>>): Promise<Undo> {
  return patchWithUndo(id, patch);
}

/** Kukába (soft delete); a Kuka oldalon 30 napig visszaállítható. */
export function deleteTodo(id: string): Promise<Undo> {
  return patchWithUndo(id, { deletedAt: nowIso() });
}

/**
 * Egy csoport új sorrendje húzás után: a felsorolt feladatok ebbe a csoportba kerülnek, ebben a sorrendben.
 * A Kész csoportba húzott feladat elvégzettnek, onnan kihúzva nyitottnak számít.
 */
export async function arrangeGroup(group: 'today' | 'later' | 'done', ids: string[]): Promise<Undo> {
  const db = getDb();
  const before = (await db.todos.bulkGet(ids)).filter((t): t is Todo => !!t);
  const now = nowIso();
  await db.transaction('rw', db.todos, async () => {
    for (const [i, id] of ids.entries()) {
      const t = before.find((x) => x.id === id);
      if (!t) continue;
      if (group === 'done') {
        if (t.status !== 'done') await db.todos.update(id, { status: 'done', completedAt: now, updatedAt: now });
      } else {
        await db.todos.update(id, { bucket: group, order: i, status: 'open', completedAt: null, updatedAt: now });
      }
    }
  });
  return async () => {
    await db.todos.bulkPut(before.map((t) => ({ ...t, updatedAt: nowIso() })));
  };
}
