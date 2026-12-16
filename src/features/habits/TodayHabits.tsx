import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import type { Habit, TimeOfDay } from '../../db/types';
import { logicalDate } from '../../lib/day';
import { useToast } from '../../ui/Toast';
import { EntryEditor } from './EntryEditor';
import { AutoHabitCard, HabitCard } from './HabitCard';
import { goalReached, isDueOn, TIME_OF_DAY_LABELS, weekStats } from './logic';
import { SuggestionPicker } from './SuggestionPicker';
import { useHabitDay, useTick } from './useHabitData';

const GROUPS: TimeOfDay[] = ['morning', 'day', 'evening', 'anytime'];

/** A Ma képernyő szokáslistája napszakonként, a nem esedékesek összecsukva. */
export function TodayHabits() {
  const { selectedDate, isToday } = useDate();
  const data = useHabitDay(selectedDate);
  const toast = useToast();
  const now = useTick(!!data?.timers.length);
  const [editing, setEditing] = useState<{ habit: Habit; focus: 'value' | 'note' } | null>(null);
  const [showOther, setShowOther] = useState(false);

  if (!data) return null;

  // Pótláskor a később felvett szokások is látszanak, hogy a korábbi napok is kitölthetők legyenek.
  const habits = data.habits;

  if (habits.length === 0) {
    return (
      <section className="card">
        <h2>Kezdd néhány szokással</h2>
        <p className="muted">Válassz a javaslatok közül, vagy vegyél fel sajátot.</p>
        <SuggestionPicker onDone={(n) => n && toast.show(`${n} szokás felvéve.`)} />
        <p className="row">
          <Link to="/szokas/uj" className="btn">
            + Saját szokás
          </Link>
        </p>
      </section>
    );
  }

  const info = habits.map((h) => {
    const values = data.weekValues.get(h.id) ?? new Map<string, number>();
    const entry = data.entries.get(h.id);
    const week = weekStats(h, values, selectedDate);
    // Automatikus szokásnál a számolt érték számít; ha még nincs adat, nem számoljuk bele a „kész” arányba.
    const value = h.auto ? values.get(selectedDate) : entry?.value;
    return { h, entry, week, value, due: isDueOn(h, selectedDate, value, week) };
  });
  const due = info.filter((x) => x.due);
  const other = info.filter((x) => !x.due);
  const counted = due.filter((x) => !x.h.auto || x.value !== undefined);
  const doneCount = counted.filter((x) => goalReached(x.h, x.value, x.week)).length;

  const card = (x: (typeof info)[number]) =>
    x.h.auto ? (
      <AutoHabitCard key={x.h.id} habit={x.h} date={selectedDate} value={x.week.values?.get(selectedDate)} records={data.records} />
    ) : (
    <HabitCard
      key={x.h.id}
      habit={x.h}
      date={selectedDate}
      isToday={isToday}
      entry={x.entry}
      week={x.week}
      timer={data.timers.find((t) => t.habitId === x.h.id)}
      lastOccurrence={data.lastOccurrence.get(x.h.id)}
      startDate={logicalDate(new Date(x.h.createdAt))}
      now={now}
      onEdit={(focus) => setEditing({ habit: x.h, focus })}
    />
  );

  return (
    <section aria-label="Szokások">
      <div className="section-head">
        <h2>Szokások</h2>
        <span className="muted small" aria-live="polite">
          {doneCount} / {counted.length} kész
        </span>
      </div>
      {GROUPS.map((g) => {
        const items = due.filter((x) => x.h.timeOfDay === g);
        if (!items.length) return null;
        return (
          <div key={g} className="habit-group">
            <h3>{TIME_OF_DAY_LABELS[g]}</h3>
            <ul className="habit-list">{items.map(card)}</ul>
          </div>
        );
      })}
      {due.length === 0 && <p className="card empty muted">Erre a napra nincs esedékes szokás.</p>}
      {other.length > 0 && (
        <div className="habit-group">
          <button className="disclosure" aria-expanded={showOther} onClick={() => setShowOther((s) => !s)}>
            {showOther ? '▾' : '▸'} Nem mai ({other.length})
          </button>
          {showOther && <ul className="habit-list">{other.map(card)}</ul>}
        </div>
      )}
      <p className="row">
        <Link to="/szokas/uj" className="btn btn-ghost">
          + Új szokás
        </Link>
      </p>
      <EntryEditor
        habit={editing?.habit ?? null}
        focus={editing?.focus}
        date={selectedDate}
        entry={editing ? data.entries.get(editing.habit.id) : undefined}
        onClose={() => setEditing(null)}
      />
    </section>
  );
}
