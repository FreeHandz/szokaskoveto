// Teendők csoportosítása és napi statisztika (tiszta függvények, UI nélkül tesztelve).
import type { Todo } from '../../db/types';
import { logicalDate } from '../../lib/day';

export type TodoGroup = 'today' | 'later' | 'done';

/** A megjelenítés csoportja: a mai vagy lejárt határidejű nyitott feladat mindig a Ma csoportban van. */
export function groupOf(todo: Todo, today: string): TodoGroup {
  if (todo.status === 'done') return 'done';
  if (todo.dueDate && todo.dueDate <= today) return 'today';
  return todo.bucket;
}

/** Igaz, ha a feladatot csak a határideje tartja a Ma csoportban. */
export function pinnedByDue(todo: Todo, today: string): boolean {
  return todo.status === 'open' && todo.bucket === 'later' && !!todo.dueDate && todo.dueDate <= today;
}

/** Az elvégzés logikai napja (a nap határát figyelembe véve). */
export function completedOn(todo: Todo, dayBoundary: string): string | null {
  return todo.completedAt ? logicalDate(new Date(todo.completedAt), dayBoundary) : null;
}

export interface GroupedTodos {
  today: Todo[];
  later: Todo[];
  /** Elvégzés szerint csökkenő sorrendben; a mai elvégzettek vannak felül. */
  done: Todo[];
  doneToday: number;
}

export function groupTodos(todos: Todo[], today: string, dayBoundary: string): GroupedTodos {
  const live = todos.filter((t) => !t.deletedAt);
  const byOrder = (a: Todo, b: Todo) => a.order - b.order || a.createdAt.localeCompare(b.createdAt);
  const done = live.filter((t) => t.status === 'done').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  return {
    today: live.filter((t) => groupOf(t, today) === 'today').sort(byOrder),
    later: live.filter((t) => groupOf(t, today) === 'later').sort(byOrder),
    done,
    doneToday: done.filter((t) => completedOn(t, dayBoundary) === today).length,
  };
}

/** Elvégzett teendők száma naponként (az elemzés „Elvégzett teendők” változója). */
export function completedPerDay(todos: Todo[], dayBoundary: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of todos) {
    if (t.deletedAt || t.status !== 'done') continue;
    const d = completedOn(t, dayBoundary);
    if (d) out.set(d, (out.get(d) ?? 0) + 1);
  }
  return out;
}

export type DueState = 'overdue' | 'today' | 'future';

export function dueState(dueDate: string, today: string): DueState {
  return dueDate < today ? 'overdue' : dueDate === today ? 'today' : 'future';
}
