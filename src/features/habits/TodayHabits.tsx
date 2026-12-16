import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import type { Habit, TimeOfDay } from '../../db/types';
import { getDb } from '../../db/db';
import { setEntryValue } from '../../db/habits';
import { addDays, logicalDate } from '../../lib/day';
import { useLowEnergy } from '../journal/energy';
import { useToast } from '../../ui/Toast';
import { EntryEditor } from './EntryEditor';
import { AutoHabitCard, HabitCard, type EditFocus } from './HabitCard';
import { goalReached, isDayDone, isDueOn, isScheduledDay, newMilestone, TIME_OF_DAY_LABELS, weekStats, type ValueMap } from './logic';
import { SuggestionPicker } from './SuggestionPicker';
import { useHabitDay, useTick } from './useHabitData';

const GROUPS: TimeOfDay[] = ['morning', 'day', 'evening', 'anytime'];

/** A Ma képernyő szokáslistája napszakonként, a nem esedékesek összecsukva. */
export function TodayHabits() {
  const { selectedDate, isToday } = useDate();
  const data = useHabitDay(selectedDate);
  const toast = useToast();
  const now = useTick(!!data?.timers.length);
  const [editing, setEditing] = useState<{ habit: Habit; focus: EditFocus } | null>(null);
  const lowEnergy = useLowEnergy(selectedDate);
  const [showOther, setShowOther] = useState(false);
  // A kerülendő szokások külön fülön, hogy ne legyenek folyton szem előtt; mindig a jókkal indul.
  const [tab, setTab] = useState<'good' | 'bad'>('good');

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
  const hasBad = info.some((x) => x.h.polarity === 'avoid');
  const activeTab = hasBad ? tab : 'good';
  const shown = info.filter((x) => (x.h.polarity === 'avoid') === (activeTab === 'bad'));
  const due = shown.filter((x) => x.due);
  const other = shown.filter((x) => !x.due);
  // A semleges szokás nem cél, így a „kész” arányba sem számít.
  const counted = due.filter((x) => x.h.polarity !== 'neutral' && (!x.h.auto || x.value !== undefined));
  const doneCount = counted.filter((x) => goalReached(x.h, x.value, x.week)).length;

  // Teljesítés után: elért mérföldkő és a lánc következő szokása egy üzenetben.
  const completed = async (h: Habit) => {
    const rows = (await getDb().habitEntries.where('habitId').equals(h.id).toArray()).filter((e) => !e.deletedAt);
    const after: ValueMap = new Map(rows.map((e) => [e.date, e.value]));
    const before: ValueMap = new Map(after);
    before.delete(selectedDate);
    const milestone = newMilestone(h, before, after);
    const next = info.find((x) => x.h.chainAfter === h.id && !x.h.auto && !goalReached(x.h, x.value, x.week));
    if (!milestone && !next) return;
    const parts = [milestone ? `Mérföldkő: ${milestone} – ${h.name}` : null, next ? `Következő: ${next.h.name}` : null].filter(Boolean);
    toast.show(parts.join(' · '), {
      durationMs: 7000,
      action: next
        ? next.h.type === 'binary'
          ? { label: 'Kész', run: async () => void (await setEntryValue(next.h.id, selectedDate, next.h.polarity === 'avoid' ? 0 : 1)) }
          : { label: 'Megnyitás', run: () => setEditing({ habit: next.h, focus: 'value' }) }
        : undefined,
    });
  };

  // Gyengébb nap: alacsony energia, vagy az előző (ütemezett) napon kimaradt.
  const yesterday = addDays(selectedDate, -1);
  const weak = (h: Habit) => {
    if (h.polarity !== 'build' || !h.why) return false;
    if (lowEnergy) return true;
    const values = data.weekValues.get(h.id);
    return isScheduledDay(h, yesterday) && yesterday >= logicalDate(new Date(h.createdAt)) && !isDayDone(h, values?.get(yesterday));
  };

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
      showWhy={weak(x.h)}
      onCompleted={completed}
    />
  );

  return (
    <section aria-label="Szokások">
      <div className="section-head">
        {hasBad ? (
          <div className="segmented habit-tabs" role="tablist" aria-label="Szokások típusa">
            <button type="button" role="tab" aria-selected={activeTab === 'good'} className={activeTab === 'good' ? 'active' : ''} onClick={() => setTab('good')}>
              Szokások
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'bad'} className={activeTab === 'bad' ? 'active' : ''} onClick={() => setTab('bad')}>
              Kerülendő
            </button>
          </div>
        ) : (
          <h2>Szokások</h2>
        )}
        <span className="muted small" aria-live="polite">
          {doneCount} / {counted.length} {activeTab === 'bad' ? 'tiszta' : 'kész'}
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
      {due.length === 0 && <p className="card empty muted">{activeTab === 'bad' ? 'Nincs kerülendő szokás erre a napra.' : 'Erre a napra nincs esedékes szokás.'}</p>}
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
