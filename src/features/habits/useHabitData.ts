import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDb } from '../../db/db';
import type { Habit, HabitEntry, Timer } from '../../db/types';
import { addDays, startOfWeek } from '../../lib/day';
import { autoValues, sleepRecords, type SleepRecord } from './auto';
import type { ValueMap } from './logic';

export interface HabitDayData {
  habits: Habit[];
  /** habitId → (dátum → érték) a kiválasztott nap hetére (hétfőtől a napig). */
  weekValues: Map<string, ValueMap>;
  /** habitId → a kiválasztott napi bejegyzés. */
  entries: Map<string, HabitEntry>;
  /** Kerülendő szokásoknál: az utolsó előfordulás a kiválasztott napig. */
  lastOccurrence: Map<string, string>;
  timers: Timer[];
  /** Alvási adatok az automatikus szokásokhoz. */
  records: Map<string, SleepRecord>;
}

/** Az összes Garmin-sor és reggeli bejegyzés alvási adatai (kis adatmennyiség). */
export async function loadSleepRecords(): Promise<Map<string, SleepRecord>> {
  const db = getDb();
  const health = await db.healthDaily.toArray();
  const morning = (await db.journalEntries.toArray()).filter((e) => e.kind === 'morning');
  return sleepRecords(health, morning);
}

export async function activeHabits(): Promise<Habit[]> {
  const all = await getDb().habits.orderBy('order').toArray();
  return all.filter((h) => !h.deletedAt && !h.archivedAt);
}

export function useHabitDay(date: string): HabitDayData | undefined {
  return useLiveQuery(async () => {
    const db = getDb();
    const habits = await activeHabits();
    // A hét eleje, de legalább az előző nap is (a „gyengébb nap” felismeréséhez hétfőn is).
    const from = [startOfWeek(date), addDays(date, -1)].sort()[0];
    const rows = await db.habitEntries.where('date').between(from, date, true, true).toArray();
    const weekValues = new Map<string, ValueMap>();
    const entries = new Map<string, HabitEntry>();
    for (const e of rows) {
      if (e.deletedAt) continue;
      if (!weekValues.has(e.habitId)) weekValues.set(e.habitId, new Map());
      weekValues.get(e.habitId)!.set(e.date, e.value);
      if (e.date === date) entries.set(e.habitId, e);
    }
    const lastOccurrence = new Map<string, string>();
    for (const h of habits.filter((x) => x.polarity === 'avoid')) {
      const last = await db.habitEntries
        .where('[habitId+date]')
        .between([h.id, Dexie.minKey], [h.id, date], true, true)
        .reverse()
        .filter((e) => !e.deletedAt && e.value > 0)
        .first();
      if (last) lastOccurrence.set(h.id, last.date);
    }
    const timers = (await db.timers.toArray()).filter((t) => !t.deletedAt);
    const records = await loadSleepRecords();
    // Az automatikus szokások értéke számolt, nem bejelölt.
    for (const h of habits.filter((x) => x.auto)) {
      const all = autoValues(h, records);
      const week: ValueMap = new Map();
      for (const [d, v] of all) if (d >= from && d <= date) week.set(d, v);
      weekValues.set(h.id, week);
      entries.delete(h.id);
    }
    return { habits, weekValues, entries, lastOccurrence, timers, records };
  }, [date]);
}

export function useRunningTimers(): { timers: Timer[]; habits: Map<string, Habit> } {
  return (
    useLiveQuery(async () => {
      const db = getDb();
      const timers = (await db.timers.orderBy('id').toArray()).filter((t) => !t.deletedAt);
      const habits = new Map<string, Habit>();
      for (const t of timers) {
        const h = await db.habits.get(t.habitId);
        if (h) habits.set(h.id, h);
      }
      return { timers: timers.sort((a, b) => a.startedAt.localeCompare(b.startedAt)), habits };
    }) ?? { timers: [], habits: new Map() }
  );
}

/** Másodpercenként újrarajzol, amíg `active` igaz (futó stopperekhez). */
export function useTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** Egy szokás összes élő bejegyzése (részletes nézethez). */
export function useHabitHistory(habitId: string | undefined) {
  return useLiveQuery(async () => {
    if (!habitId) return null;
    const db = getDb();
    const habit = await db.habits.get(habitId);
    if (!habit) return null;
    const rows = await db.habitEntries.where('habitId').equals(habitId).toArray();
    let values: ValueMap = new Map();
    const notes = new Map<string, string>();
    const live = rows.filter((e) => !e.deletedAt);
    for (const e of live) {
      values.set(e.date, e.value);
      if (e.note) notes.set(e.date, e.note);
    }
    if (habit.auto) values = autoValues(habit, await loadSleepRecords());
    return { habit, values, notes, entries: live };
  }, [habitId]);
}
