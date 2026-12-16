import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { addTodo } from '../../db/todos';
import { TodoItem } from './TodoItem';
import { useGroupedTodos } from './useTodos';

/** A mai teendők kompakt kártyája a Ma képernyőn, a szokások alatt; innen is kipipálhatók. */
export function TodayTodos() {
  const { isToday } = useDate();
  const data = useGroupedTodos();
  const [title, setTitle] = useState('');
  if (!data || !isToday) return null;
  return (
    <section className="card today-todos" aria-label="Mai teendők">
      <div className="section-head">
        <h2>
          Teendők <span className="muted small">{data.doneToday ? `ma kész: ${data.doneToday}` : ''}</span>
        </h2>
        <Link to="/teendok" className="btn btn-small btn-ghost">
          Mind →
        </Link>
      </div>
      {data.today.length > 0 ? (
        <ul className="todo-list">
          {data.today.slice(0, 8).map((t) => (
            <TodoItem key={t.id} todo={t} compact />
          ))}
        </ul>
      ) : (
        <p className="muted small">Nincs mai teendő.</p>
      )}
      {data.today.length > 8 && (
        <Link to="/teendok" className="muted small">
          + még {data.today.length - 8}
        </Link>
      )}
      <form
        className="todo-add compact"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          await addTodo(title);
          setTitle('');
        }}
      >
        <input type="text" value={title} maxLength={200} placeholder="+ Új mai teendő" aria-label="Új mai teendő" onChange={(e) => setTitle(e.target.value)} />
      </form>
    </section>
  );
}
