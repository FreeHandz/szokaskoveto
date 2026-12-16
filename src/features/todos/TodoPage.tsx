import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { addTodo, arrangeGroup } from '../../db/todos';
import type { Todo } from '../../db/types';
import { useToast } from '../../ui/Toast';
import type { TodoGroup } from './logic';
import { TodoItem } from './TodoItem';
import { useGroupedTodos } from './useTodos';

const GROUP_LABELS: Record<TodoGroup, string> = { today: 'Ma', later: 'Később', done: 'Kész' };

interface DragState {
  id: string;
  from: TodoGroup;
  group: TodoGroup;
  index: number;
}

export function TodoPage() {
  const data = useGroupedTodos();
  const { today } = useDate();
  const toast = useToast();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  // N billentyű: a Layout ide navigál `focusAdd` állapottal.
  useEffect(() => {
    if ((location.state as { focusAdd?: number } | null)?.focusAdd) inputRef.current?.focus();
  }, [location.state, !!data]);

  if (!data) return null;
  const lists: Record<TodoGroup, Todo[]> = { today: data.today, later: data.later, done: data.done };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addTodo(title);
    setTitle('');
    inputRef.current?.focus();
  };

  // ---- Húzás csoporton belül és csoportok között ----
  const locate = (x: number, y: number): { group: TodoGroup; index: number } | null => {
    const el = document.elementFromPoint(x, y);
    const groupEl = el?.closest<HTMLElement>('[data-group]');
    if (!groupEl) return null;
    const group = groupEl.dataset.group as TodoGroup;
    if (group === 'done' && !doneOpen) return { group, index: 0 };
    const rows = [...groupEl.querySelectorAll<HTMLElement>('[data-todo-id]')].filter((r) => r.dataset.todoId !== dragRef.current?.id);
    let index = rows.length;
    for (const [i, r] of rows.entries()) {
      const b = r.getBoundingClientRect();
      if (y < b.top + b.height / 2) {
        index = i;
        break;
      }
    }
    return { group, index };
  };

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, todo: Todo) => {
    e.preventDefault();
    e.stopPropagation();
    const from: TodoGroup = data.today.includes(todo) ? 'today' : 'later';
    const state = { id: todo.id, from, group: from, index: lists[from].indexOf(todo) };
    dragRef.current = state;
    setDrag(state);
    const move = (ev: PointerEvent) => {
      const hit = locate(ev.clientX, ev.clientY);
      if (hit && dragRef.current) {
        dragRef.current = { ...dragRef.current, ...hit };
        setDrag(dragRef.current);
      }
    };
    const up = async () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!d) return;
      const ids = lists[d.group].map((t) => t.id).filter((id) => id !== d.id);
      ids.splice(Math.min(d.index, ids.length), 0, d.id);
      if (d.group === d.from && ids.join() === lists[d.from].map((t) => t.id).join()) return;
      const undo = await arrangeGroup(d.group, d.group === 'done' ? [d.id] : ids);
      const moved = [...data.today, ...data.later].find((t) => t.id === d.id);
      if (d.group === 'later' && moved && moved.dueDate && moved.dueDate <= today) {
        toast.show('A határidő miatt a Ma csoportban marad, amíg nem módosítod.', { undo });
      } else if (d.group !== d.from) {
        toast.show(`Áthelyezve: ${GROUP_LABELS[d.group]}`, { undo });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const renderList = (group: TodoGroup) => {
    const items = lists[group];
    const dropAt = drag && drag.group === group ? drag.index : -1;
    // A húzott sor a helyén marad (halványan), hogy a többi ne ugorjon el a mutató alól.
    const visible = items;
    const rows: React.ReactNode[] = [];
    let idx = 0;
    for (const t of visible) {
      if (t.id !== drag?.id && idx === dropAt) rows.push(<li key="drop" className="drop-line" aria-hidden="true" />);
      rows.push(<TodoItem key={t.id} todo={t} onDragStart={startDrag} dragging={t.id === drag?.id} />);
      if (t.id !== drag?.id) idx++;
    }
    if (dropAt >= idx && dropAt !== -1) rows.push(<li key="drop" className="drop-line" aria-hidden="true" />);
    return <ul className="todo-list">{rows}</ul>;
  };

  return (
    <div className={`page ${drag ? 'is-dragging' : ''}`}>
      <div className="page-header">
        <h1>Teendők</h1>
      </div>
      <form className="todo-add" onSubmit={add}>
        <input
          ref={inputRef}
          type="text"
          value={title}
          maxLength={200}
          placeholder="Új teendő a Ma csoportba (N)"
          aria-label="Új teendő"
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="btn btn-primary" type="submit" disabled={!title.trim()}>
          Felvétel
        </button>
      </form>

      <section className={`card todo-group ${drag?.group === 'today' ? 'drop-target' : ''}`} data-group="today" aria-label="Ma">
        <h2>
          Ma <span className="muted small">{data.today.length || ''}</span>
        </h2>
        {data.today.length === 0 && <p className="muted small">Nincs mai teendő.</p>}
        {(data.today.length > 0 || drag) && renderList('today')}
      </section>

      <section className={`card todo-group ${drag?.group === 'later' ? 'drop-target' : ''}`} data-group="later" aria-label="Később">
        <h2>
          Később <span className="muted small">{data.later.length || ''}</span>
        </h2>
        {data.later.length === 0 && <p className="muted small">Ide húzhatod, ami ráér.</p>}
        {(data.later.length > 0 || drag) && renderList('later')}
      </section>

      <section className={`card todo-group ${drag?.group === 'done' ? 'drop-target' : ''}`} data-group="done" aria-label="Kész">
        <button className="disclosure" aria-expanded={doneOpen} onClick={() => setDoneOpen((o) => !o)}>
          {doneOpen ? '▾' : '▸'} Kész ({data.done.length}){data.doneToday ? ` · ma ${data.doneToday}` : ''}
        </button>
        {doneOpen && (
          <ul className="todo-list">
            {data.done.slice(0, 100).map((t) => (
              <TodoItem key={t.id} todo={t} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
