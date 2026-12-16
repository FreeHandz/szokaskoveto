import { useLiveQuery } from 'dexie-react-hooks';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import { DEFAULT_DAY_BOUNDARY } from '../../lib/day';
import { useSetting } from '../../ui/hooks';
import { groupTodos, type GroupedTodos } from './logic';

/** Az összes teendő a valódi mai nap szerint csoportosítva (a dátumváltótól független). */
export function useGroupedTodos(): GroupedTodos | undefined {
  const { today } = useDate();
  const boundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const todos = useLiveQuery(() => getDb().todos.toArray(), []);
  return todos ? groupTodos(todos, today, boundary) : undefined;
}
