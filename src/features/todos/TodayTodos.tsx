import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { addTodo } from '../../db/todos';
import { useLowEnergy } from '../journal/energy';
import { arrangeToday } from './logic';
import { TodoItem } from './TodoItem';
import { useGroupedTodos } from './useTodos';

/** A mai teendők kompakt kártyája a Ma képernyőn, a szokások alatt; innen is kipipálhatók. */
export function TodayTodos() {
  const { isToday, selectedDate } = useDate();
  const lowEnergy = useLowEnergy(selectedDate);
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
        <TodayList todos={data.today} lowEnergy={lowEnergy} />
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

function TodayList({ todos, lowEnergy }: { todos: import('../../db/types').Todo[]; lowEnergy: boolean }) {
  const { focus, rest } = arrangeToday(todos, lowEnergy);
  const hasEnergy = rest.some((t) => t.energy);
  return (
    <>
      {focus.length > 0 && (
        <>
          <h3 className="section-label">A nap fő feladatai</h3>
          <ul className="todo-list focus-list">
            {focus.map((t) => (
              <TodoItem key={t.id} todo={t} compact />
            ))}
          </ul>
        </>
      )}
      {rest.length > 0 && (
        <>
          {focus.length > 0 && <h3 className="section-label">Többi</h3>}
          {lowEnergy && hasEnergy && <p className="muted small">Alacsony energia: a könnyű feladatok kerültek előre.</p>}
          <ul className="todo-list">
            {rest.slice(0, 8).map((t) => (
              <TodoItem key={t.id} todo={t} compact />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
