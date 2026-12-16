import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import { deleteTodo, setTodoDone, updateTodo } from '../../db/todos';
import type { Todo } from '../../db/types';
import { addDays } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { dueState, MAX_FOCUS, nextDue, pinnedByDue } from './logic';

export function formatDue(dueDate: string, today: string): string {
  if (dueDate === today) return 'ma';
  if (dueDate === addDays(today, 1)) return 'holnap';
  if (dueDate === addDays(today, -1)) return 'tegnap';
  return formatDayLong(dueDate).split(',')[0];
}

/** Kipipálás visszavonással, közös a Teendők oldalon és a Ma kártyán. */
export function useToggleTodo() {
  const toast = useToast();
  const { today } = useDate();
  return async (todo: Todo) => {
    const done = todo.status !== 'done';
    const undo = await setTodoDone(todo.id, done, today);
    const next = done && todo.repeat ? ` · következő: ${formatDue(nextDue(todo.dueDate, today, todo.repeat), today)}` : '';
    toast.show(done ? `Kész: ${todo.title}${next}` : `Újra nyitva: ${todo.title}`, { undo });
  };
}

export function useDeleteTodo() {
  const toast = useToast();
  return async (todo: Todo) => {
    const undo = await deleteTodo(todo.id);
    toast.show(`Kukába téve: ${todo.title}`, { undo });
  };
}

interface Props {
  todo: Todo;
  compact?: boolean;
  /** Húzás indítása a fogantyúról (csak a Teendők oldalon). */
  onDragStart?: (e: ReactPointerEvent<HTMLButtonElement>, todo: Todo) => void;
  dragging?: boolean;
}

export function TodoItem({ todo, compact = false, onDragStart, dragging = false }: Props) {
  const { today } = useDate();
  const toggle = useToggleTodo();
  const remove = useDeleteTodo();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [swipe, setSwipe] = useState(0);
  const swipeStart = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const done = todo.status === 'done';
  const due = todo.dueDate ? dueState(todo.dueDate, today) : null;
  const toast = useToast();
  // Legfeljebb 3 fő feladat, hogy tényleg kiemelés maradjon.
  const toggleFocus = async (t: Todo) => {
    if (t.priority !== 'high') {
      const n = (await getDb().todos.where('status').equals('open').toArray()).filter((x) => !x.deletedAt && x.priority === 'high' && x.id !== t.id).length;
      if (n >= MAX_FOCUS) {
        toast.show(`Legfeljebb ${MAX_FOCUS} fő feladat lehet. Előbb vedd le a csillagot egy másikról.`);
        return;
      }
    }
    await updateTodo(t.id, { priority: t.priority === 'high' ? 'normal' : 'high' });
  };

  // Balra húzás érintőképernyőn: 90 px után kukába.
  const onPointerDown = (e: ReactPointerEvent<HTMLLIElement>) => {
    if (e.pointerType !== 'touch' || editing || compact) return;
    swipeStart.current = { x: e.clientX, y: e.clientY, active: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLLIElement>) => {
    const s = swipeStart.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.active && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) s.active = true;
    if (s.active) setSwipe(Math.min(0, dx));
  };
  const onPointerEnd = () => {
    const s = swipeStart.current;
    swipeStart.current = null;
    if (s?.active && swipe < -90) void remove(todo);
    setSwipe(0);
  };

  return (
    <li
      className={`todo ${done ? 'is-done' : ''} ${dragging ? 'dragging' : ''} ${compact ? 'compact' : ''}`}
      data-todo-id={todo.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {swipe < 0 && (
        <span className="todo-swipe-bg" aria-hidden="true">
          {swipe < -90 ? 'Elengedve kukába' : 'Törlés'}
        </span>
      )}
      <div className="todo-inner" style={swipe ? { transform: `translateX(${swipe}px)` } : undefined}>
        {onDragStart && !done && (
          <button className="drag-handle" aria-label={`${todo.title}: húzás`} title="Húzd a sorrend vagy a csoport módosításához" onPointerDown={(e) => onDragStart(e, todo)}>
            ⋮⋮
          </button>
        )}
        <button className={`todo-check ${done ? 'checked' : ''}`} aria-pressed={done} aria-label={`${todo.title}: ${done ? 'kész, visszanyitás' : 'kész'}`} onClick={() => toggle(todo)}>
          {done ? '✓' : ''}
        </button>
        {editing ? (
          <TitleEditor todo={todo} onDone={() => setEditing(false)} />
        ) : (
          <button className="todo-title" onClick={() => !done && setEditing(true)} aria-label={done ? todo.title : `${todo.title} (szerkesztés)`}>
            {todo.title}
          </button>
        )}
        {todo.energy && !done && <span className={`todo-tag energy-${todo.energy}`}>{todo.energy === 'easy' ? 'könnyű' : 'nehéz'}</span>}
        {todo.repeat && !done && (
          <span className="todo-tag" title={todo.repeat === 'weekly' ? 'Hetente ismétlődik' : 'Havonta ismétlődik'}>
            ↻ {todo.repeat === 'weekly' ? 'hetente' : 'havonta'}
          </span>
        )}
        {todo.dueDate && (
          <span className={`todo-due due-${due}`} title={formatDayLong(todo.dueDate)}>
            {formatDue(todo.dueDate, today)}
          </span>
        )}
        {!compact && (
          <>
            <button
              className={`star ${todo.priority === 'high' ? 'on' : ''}`}
              aria-pressed={todo.priority === 'high'}
              aria-label={`${todo.title}: fő feladat`}
              onClick={() => toggleFocus(todo)}
            >
              {todo.priority === 'high' ? '★' : '☆'}
            </button>
            <button className="more-btn" aria-label={`${todo.title}: további műveletek`} onClick={() => setMenuOpen(true)}>
              ⋯
            </button>
          </>
        )}
        {compact && todo.priority === 'high' && (
          <span className="star on" aria-label="kiemelt">
            ★
          </span>
        )}
      </div>
      {menuOpen && <TodoMenu todo={todo} today={today} onClose={() => setMenuOpen(false)} onDelete={() => remove(todo)} />}
    </li>
  );
}

function TitleEditor({ todo, onDone }: { todo: Todo; onDone: () => void }) {
  const [text, setText] = useState(todo.title);
  const cancelled = useRef(false);
  const save = async () => {
    if (!cancelled.current && text.trim() && text.trim() !== todo.title) await updateTodo(todo.id, { title: text.trim() });
    onDone();
  };
  return (
    <input
      className="todo-title-input"
      autoFocus
      value={text}
      maxLength={200}
      aria-label="Teendő címe"
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function TodoMenu({ todo, today, onClose, onDelete }: { todo: Todo; today: string; onClose: () => void; onDelete: () => void }) {
  const toast = useToast();
  const pinned = pinnedByDue(todo, today);
  const setDue = (d: string | null) => updateTodo(todo.id, { dueDate: d });
  return (
    <Modal title={todo.title} open onClose={onClose}>
      <label className="field-col">
        <span>Határidő</span>
        <input type="date" value={todo.dueDate ?? ''} onChange={(e) => setDue(e.target.value || null)} />
      </label>
      <div className="row">
        <button className="btn btn-small" onClick={() => setDue(today)}>
          Ma
        </button>
        <button className="btn btn-small" onClick={() => setDue(addDays(today, 1))}>
          Holnap
        </button>
        <button className="btn btn-small" onClick={() => setDue(addDays(today, 7))}>
          Egy hét múlva
        </button>
        {todo.dueDate && (
          <button className="btn btn-small btn-ghost" onClick={() => setDue(null)}>
            Határidő törlése
          </button>
        )}
      </div>
      <div className="field">
        <span>Ismétlődés</span>
        <div className="segmented" role="radiogroup" aria-label="Ismétlődés">
          {(
            [
              [null, 'nincs'],
              ['weekly', 'hetente'],
              ['monthly', 'havonta'],
            ] as const
          ).map(([v, l]) => (
            <button key={l} role="radio" aria-checked={(todo.repeat ?? null) === v} className={(todo.repeat ?? null) === v ? 'active' : ''} onClick={() => updateTodo(todo.id, { repeat: v })}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Energiaigény</span>
        <div className="segmented" role="radiogroup" aria-label="Energiaigény">
          {(
            [
              [null, '–'],
              ['easy', 'könnyű'],
              ['hard', 'nehéz'],
            ] as const
          ).map(([v, l]) => (
            <button key={l} role="radio" aria-checked={(todo.energy ?? null) === v} className={(todo.energy ?? null) === v ? 'active' : ''} onClick={() => updateTodo(todo.id, { energy: v })}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {todo.repeat && <p className="muted small">Teljesítéskor a következő példány a Később csoportba kerül, a következő határidővel.</p>}
      {todo.status === 'open' && (
        <div className="row">
          {todo.bucket === 'later' || pinned ? (
            <button
              className="btn btn-small"
              onClick={async () => {
                await updateTodo(todo.id, { bucket: 'today' });
                onClose();
              }}
            >
              Áthelyezés: Ma
            </button>
          ) : (
            <button
              className="btn btn-small"
              onClick={async () => {
                await updateTodo(todo.id, { bucket: 'later' });
                if (todo.dueDate && todo.dueDate <= today) toast.show('A határidő miatt a Ma csoportban marad, amíg nem módosítod.');
                onClose();
              }}
            >
              Áthelyezés: Később
            </button>
          )}
        </div>
      )}
      <div className="row">
        <button
          className="btn btn-small btn-danger"
          onClick={() => {
            onClose();
            onDelete();
          }}
        >
          Törlés (Kukába)
        </button>
        <button className="btn btn-small btn-primary" onClick={onClose}>
          Kész
        </button>
      </div>
    </Modal>
  );
}
