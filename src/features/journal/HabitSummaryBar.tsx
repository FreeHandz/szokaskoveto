import { useState } from 'react';
import { setEntryValue } from '../../db/habits';
import type { Habit } from '../../db/types';
import { useToast } from '../../ui/Toast';
import { EntryEditor } from '../habits/EntryEditor';
import { goalReached, isDueOn, weekStats } from '../habits/logic';
import { useHabitDay } from '../habits/useHabitData';

/** Az esti napló összegző sávja: a nap szokásai kompaktan, a hiányzók ott helyben bejelölhetők. */
export function HabitSummaryBar({ date }: { date: string }) {
  const data = useHabitDay(date);
  const toast = useToast();
  const [editing, setEditing] = useState<Habit | null>(null);
  if (!data || data.habits.length === 0) return null;

  const items = data.habits
    .map((h) => {
      const values = data.weekValues.get(h.id) ?? new Map<string, number>();
      const entry = data.entries.get(h.id);
      const value = h.auto ? values.get(date) : entry?.value;
      const week = weekStats(h, values, date);
      return { h, value, done: goalReached(h, value, week), due: isDueOn(h, date, value, week) };
    })
    .filter((x) => x.due && (!x.h.auto || x.value !== undefined));
  const done = items.filter((x) => x.done).length;
  const goalCount = items.filter((x) => x.h.polarity !== 'neutral').length;

  return (
    <section className="summary-bar" aria-label="A nap szokásai">
      <span className="summary-count">
        {done}/{goalCount} kész
      </span>
      <div className="summary-chips">
        {items.map(({ h, value, done: ok }) => (
          <button
            key={h.id}
            type="button"
            className={`mini-chip ${ok ? 'ok' : ''} ${h.polarity === 'avoid' && (value ?? 0) > 0 ? 'bad' : ''} ${h.polarity === 'neutral' && (value ?? 0) > 0 ? 'neutral-on' : ''}`}
            disabled={!!h.auto}
            title={h.auto ? 'Automatikusan számolt' : undefined}
            aria-label={`${h.name}: ${ok ? 'kész' : 'nincs kész'}${h.auto ? ' (automatikus)' : ''}`}
            onClick={async () => {
              if (h.type === 'binary') {
                const undo = await setEntryValue(h.id, date, (value ?? 0) >= 1 ? 0 : 1);
                toast.show(`${h.name}: ${(value ?? 0) >= 1 ? 'visszavonva' : h.polarity !== 'build' ? 'megtörtént' : 'kész'}`, { undo });
              } else setEditing(h);
            }}
          >
            <span aria-hidden="true">{h.icon ?? '•'}</span> {h.name} {ok ? '✓' : ''}
          </button>
        ))}
      </div>
      <EntryEditor habit={editing} date={date} entry={editing ? data.entries.get(editing.id) : undefined} onClose={() => setEditing(null)} />
    </section>
  );
}
