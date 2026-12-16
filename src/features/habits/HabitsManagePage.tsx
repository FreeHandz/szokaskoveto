import { useLiveQuery } from 'dexie-react-hooks';
import { SuggestionPicker } from './SuggestionPicker';
import { useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../app/PageHeader';
import { getDb } from '../../db/db';
import { reorderHabits, setHabitArchived } from '../../db/habits';
import type { Habit } from '../../db/types';
import { useToast } from '../../ui/Toast';
import { describeSchedule, TIME_OF_DAY_LABELS } from './logic';

/** Szokások kezelése: sorrend húzással (vagy fel/le gombokkal), archiválás. */
export function HabitsManagePage() {
  const toast = useToast();
  const all = useLiveQuery(async () => (await getDb().habits.orderBy('order').toArray()).filter((h) => !h.deletedAt), [], []);
  const active = all.filter((h) => !h.archivedAt);
  const archived = all.filter((h) => h.archivedAt);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const drag = useRef<{ id: string; startY: number; rowH: number; startIndex: number } | null>(null);

  const order = dragOrder ?? active.map((h) => h.id);
  const byId = new Map(active.map((h) => [h.id, h]));
  const list = order.map((id) => byId.get(id)).filter((h): h is Habit => !!h);

  const move = async (id: string, dir: -1 | 1) => {
    const ids = active.map((h) => h.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await reorderHabits(ids);
  };

  const onHandleDown = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    const row = (e.currentTarget.closest('li') as HTMLElement) ?? e.currentTarget;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, startY: e.clientY, rowH: row.getBoundingClientRect().height, startIndex: order.indexOf(id) };
    setDragOrder(order);
  };
  const onHandleMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const base = active.map((h) => h.id).filter((x) => x !== d.id);
    const target = Math.max(0, Math.min(base.length, d.startIndex + Math.round((e.clientY - d.startY) / d.rowH)));
    base.splice(target, 0, d.id);
    setDragOrder(base);
  };
  const onHandleUp = async () => {
    if (!drag.current) return;
    drag.current = null;
    if (dragOrder) await reorderHabits(dragOrder);
    setDragOrder(null);
  };

  return (
    <div className="page">
      <PageHeader title="Szokások" back="/beallitasok" />
      <div className="row">
        <Link to="/szokas/uj" className="btn btn-primary">
          + Új szokás
        </Link>
      </div>
      <details className="card">
        <summary>
          <strong>Javaslatok</strong> <span className="muted small">(pl. testsúly, fehérje)</span>
        </summary>
        <SuggestionPicker existingNames={(all ?? []).map((h) => h.name)} onDone={(n) => n && toast.show(`${n} szokás felvéve.`)} />
      </details>
      {list.length === 0 ? (
        <div className="card empty">Még nincs szokásod.</div>
      ) : (
        <ul className="card list manage-list" aria-label="Aktív szokások">
          {list.map((h, i) => (
            <li key={h.id} className={`list-row ${dragOrder && drag.current?.id === h.id ? 'dragging' : ''}`}>
              <button
                className="drag-handle"
                aria-label={`${h.name} áthelyezése húzással`}
                title="Húzd a sorrend módosításához"
                onPointerDown={(e) => onHandleDown(e, h.id)}
                onPointerMove={onHandleMove}
                onPointerUp={onHandleUp}
                onPointerCancel={onHandleUp}
              >
                ⠿
              </button>
              <Link to={`/szokas/${h.id}`} className="manage-name">
                <span className="color-dot" style={{ background: h.color }} aria-hidden="true" />
                <span>
                  {h.icon} <strong>{h.name}</strong>
                  <span className="muted small">
                    {' '}
                    {describeSchedule(h)} · {TIME_OF_DAY_LABELS[h.timeOfDay].toLowerCase()}
                    {h.polarity === 'avoid' ? ' · kerülendő' : h.polarity === 'neutral' ? ' · semleges' : ''}
                  </span>
                </span>
              </Link>
              <span className="row-tight">
                <button className="btn btn-small btn-ghost" onClick={() => move(h.id, -1)} disabled={i === 0} aria-label={`${h.name} feljebb`}>
                  ↑
                </button>
                <button className="btn btn-small btn-ghost" onClick={() => move(h.id, 1)} disabled={i === list.length - 1} aria-label={`${h.name} lejjebb`}>
                  ↓
                </button>
                <Link to={`/szokas/${h.id}/szerkesztes`} className="btn btn-small">
                  Szerkesztés
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <section className="card">
          <h2>Archivált</h2>
          <ul className="list">
            {archived.map((h) => (
              <li key={h.id} className="list-row">
                <Link to={`/szokas/${h.id}`}>
                  {h.icon} {h.name}
                </Link>
                <button
                  className="btn btn-small"
                  onClick={async () => {
                    const undo = await setHabitArchived(h.id, false);
                    toast.show(`${h.name} visszakerült a listára.`, { undo });
                  }}
                >
                  Visszaállítás
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
