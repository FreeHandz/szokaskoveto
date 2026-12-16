// Szokások, bejegyzések és stopperek adatelérése. Minden módosító függvény
// egy visszavonó függvényt ad vissza (5 másodperces „Visszavonás” üzenethez).
import { round } from '../features/habits/logic';
import { getDb } from './db';
import { DEFAULT_DAY_BOUNDARY, formatHHmm, logicalDate } from '../lib/day';
import { baseFields, getSetting, nowIso } from './repo';
import type { Habit, HabitEntry, Timer } from './types';

export type Undo = () => Promise<void>;

export type HabitInput = Omit<Habit, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'order' | 'archivedAt'>;

export const HABIT_COLORS = ['#2f6f5e', '#3a6ea5', '#8a5a9e', '#b0603a', '#a3842a', '#4d8a8a', '#a14a5f', '#5f6b7a'];

export function defaultHabitInput(): HabitInput {
  return {
    name: '',
    type: 'binary',
    polarity: 'build',
    unit: null,
    step: null,
    target: null,
    targetPeriod: 'day',
    schedule: { kind: 'daily' },
    timeOfDay: 'anytime',
    color: HABIT_COLORS[0],
    icon: null,
    auto: null,
  };
}

export async function createHabit(input: HabitInput): Promise<Habit> {
  const db = getDb();
  return db.transaction('rw', db.habits, async () => {
    const last = await db.habits.orderBy('order').last();
    const habit: Habit = { ...baseFields(), ...input, order: (last?.order ?? -1) + 1, archivedAt: null };
    await db.habits.add(habit);
    return habit;
  });
}

export async function updateHabit(id: string, patch: Partial<HabitInput>): Promise<Undo> {
  const db = getDb();
  const before = await db.habits.get(id);
  await db.habits.update(id, { ...patch, updatedAt: nowIso() });
  return async () => {
    if (before) await db.habits.put({ ...before, updatedAt: nowIso() });
  };
}

export async function setHabitArchived(id: string, archived: boolean): Promise<Undo> {
  const db = getDb();
  const now = nowIso();
  await db.habits.update(id, { archivedAt: archived ? now : null, updatedAt: now });
  return async () => {
    await db.habits.update(id, { archivedAt: archived ? null : now, updatedAt: nowIso() });
  };
}

/** Új sorrend a megadott azonosítók szerint. */
export async function reorderHabits(ids: string[]): Promise<void> {
  const db = getDb();
  const now = nowIso();
  await db.transaction('rw', db.habits, async () => {
    for (let i = 0; i < ids.length; i++) {
      const h = await db.habits.get(ids[i]);
      if (h && h.order !== i) await db.habits.update(ids[i], { order: i, updatedAt: now });
    }
  });
}

// ---- Bejegyzések ----

function findEntry(habitId: string, date: string) {
  return getDb().habitEntries.where('[habitId+date]').equals([habitId, date]).first();
}

/** Egy bejegyzés visszaállítása a korábbi állapotára (vagy kukába, ha nem létezett). */
function restoreEntry(prev: HabitEntry | null, createdId: string): Undo {
  return async () => {
    const db = getDb();
    if (prev) await db.habitEntries.put({ ...prev, updatedAt: nowIso() });
    else await db.habitEntries.update(createdId, { deletedAt: nowIso(), updatedAt: nowIso() });
  };
}

/** A bejelölés ideje: csak a mai napra, a pillanatnyi idő (a pótlásnál nem tudjuk, mikor történt). */
async function checkTime(date: string, now = new Date()): Promise<string | null> {
  const boundary = await getSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  return logicalDate(now, boundary) === date ? formatHHmm(now.getHours() * 60 + now.getMinutes()) : null;
}

async function upsertEntry(habitId: string, date: string, change: (cur: HabitEntry | null, now: string | null) => Partial<HabitEntry>): Promise<Undo> {
  const db = getDb();
  const time = await checkTime(date);
  return db.transaction('rw', db.habitEntries, async () => {
    const existing = (await findEntry(habitId, date)) ?? null;
    const live = existing && !existing.deletedAt ? existing : null;
    const patch = { ...change(live, time) };
    // Időpont: az első pozitív értéknél rögzül; nullára állításkor törlődik. A kihagyás oka csak 0-nál marad meg.
    if (patch.value !== undefined) {
      if (patch.value > 0) {
        if (!live?.time && patch.time === undefined) patch.time = time;
        if (patch.skipReason === undefined) patch.skipReason = null;
      } else {
        if (patch.time === undefined) patch.time = null;
        if (patch.times === undefined) patch.times = [];
        if (patch.triggers === undefined) patch.triggers = [];
      }
    }
    if (existing) {
      const next: HabitEntry = {
        ...existing,
        ...(live ? {} : { value: 0, note: null }),
        ...patch,
        deletedAt: null,
        updatedAt: nowIso(),
      };
      await db.habitEntries.put(next);
      return restoreEntry(existing, existing.id);
    }
    const created: HabitEntry = { ...baseFields(), habitId, date, value: 0, note: null, ...patch };
    await db.habitEntries.add(created);
    return restoreEntry(null, created.id);
  });
}

export function setEntryValue(habitId: string, date: string, value: number): Promise<Undo> {
  return upsertEntry(habitId, date, () => ({ value: Math.max(0, round(value)) }));
}

/** Az eddigi koppintások időpontjai (a régebbi, csak első időpontot tároló bejegyzéseknél abból). */
export function entryTimes(e: Pick<HabitEntry, 'value' | 'time' | 'times'> | null | undefined): string[] {
  if (!e || e.value <= 0) return [];
  if (e.times?.length) return e.times;
  return e.time ? [e.time] : [];
}

/** Koppintás (+/−): pluszra az aktuális időpont hozzáadódik, mínuszra az utolsó törlődik. */
export function adjustEntry(habitId: string, date: string, delta: number): Promise<Undo> {
  return upsertEntry(habitId, date, (cur, now) => {
    const value = Math.max(0, round((cur?.value ?? 0) + delta));
    const times = [...entryTimes(cur)];
    if (delta > 0 && now) times.push(now);
    else if (delta < 0) times.pop();
    if (value === 0) return { value };
    return { value, times, time: times[0] ?? cur?.time ?? null };
  });
}

export function setEntry(habitId: string, date: string, value: number, note: string | null, extra: Partial<Pick<HabitEntry, 'time' | 'times' | 'triggers' | 'skipReason'>> = {}): Promise<Undo> {
  return upsertEntry(habitId, date, () => ({ ...extra, value: Math.max(0, round(value)), note: note?.trim() ? note.trim() : null }));
}

// ---- Stopperek ----

export async function startTimer(habitId: string, date: string, now = new Date()): Promise<Undo> {
  const db = getDb();
  const timer = await db.transaction('rw', db.timers, async () => {
    const running = await db.timers.where('habitId').equals(habitId).filter((t) => !t.deletedAt).first();
    if (running) return null;
    const t: Timer = { ...baseFields(now.toISOString()), habitId, date, startedAt: now.toISOString() };
    await db.timers.add(t);
    return t;
  });
  return async () => {
    if (timer) await db.timers.delete(timer.id);
  };
}

/** Leállítás: az eltelt idő hozzáadódik a stopper napjának értékéhez, a stopper törlődik. */
export async function stopTimer(timerId: string, now = new Date()): Promise<{ undo: Undo; seconds: number }> {
  const db = getDb();
  return db.transaction('rw', db.timers, db.habitEntries, db.settings, async () => {
    const timer = await db.timers.get(timerId);
    if (!timer) return { undo: async () => undefined, seconds: 0 };
    const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(timer.startedAt)) / 1000));
    // Az időpont a stopper indítása (akkor kezdődött a tevékenység).
    const startTime = await checkTime(timer.date, new Date(timer.startedAt));
    const undoEntry = await upsertEntry(timer.habitId, timer.date, (cur) => ({
      value: Math.max(0, round((cur?.value ?? 0) + seconds)),
      time: cur?.time ?? startTime,
    }));
    await db.timers.delete(timer.id);
    const undo: Undo = async () => {
      await undoEntry();
      await db.timers.put({ ...timer, updatedAt: nowIso() });
    };
    return { undo, seconds };
  });
}

/** Stopper elvetése (az eltelt idő nem adódik hozzá). */
export async function discardTimer(timerId: string): Promise<Undo> {
  const db = getDb();
  const timer = await db.timers.get(timerId);
  await db.timers.delete(timerId);
  return async () => {
    if (timer) await db.timers.put(timer);
  };
}

// ---- Automatikusan számolt szokások ----

const AUTO_DEFS: Record<string, { name: string; icon: string; timeOfDay: Habit['timeOfDay'] }> = {
  bedtimeOnTime: { name: 'Lefekvés időben', icon: '🌙', timeOfDay: 'evening' },
  wakeOnTime: { name: 'Ébredés időben', icon: '⏰', timeOfDay: 'morning' },
  sleepAtLeast: { name: 'Alvás legalább 7 óra', icon: '😴', timeOfDay: 'morning' },
};

export function sleepHabitName(minutes: number): string {
  return `Alvás legalább ${new Intl.NumberFormat('hu-HU').format(minutes / 60)} óra`;
}

/** Bekapcsolás: ha már volt ilyen (archiválva), azt állítja vissza, különben újat vesz fel. */
export async function enableAutoHabit(kind: string): Promise<Habit> {
  const db = getDb();
  const existing = (await db.habits.toArray()).find((h) => h.auto === kind && !h.deletedAt);
  if (existing) {
    if (existing.archivedAt) await db.habits.update(existing.id, { archivedAt: null, updatedAt: nowIso() });
    return existing;
  }
  const def = AUTO_DEFS[kind];
  return createHabit({
    ...defaultHabitInput(),
    name: def.name,
    icon: def.icon,
    timeOfDay: def.timeOfDay,
    target: kind === 'sleepAtLeast' ? 420 : null,
    color: HABIT_COLORS[1],
    auto: kind,
  });
}

/** Kikapcsolás = archiválás, így a korábbi napok megmaradnak az elemzéshez. */
export async function disableAutoHabit(kind: string): Promise<void> {
  const db = getDb();
  const now = nowIso();
  for (const h of await db.habits.toArray()) {
    if (h.auto === kind && !h.archivedAt && !h.deletedAt) await db.habits.update(h.id, { archivedAt: now, updatedAt: now });
  }
}

export async function setSleepTarget(minutes: number): Promise<void> {
  const db = getDb();
  for (const h of await db.habits.toArray()) {
    if (h.auto === 'sleepAtLeast' && !h.deletedAt) await db.habits.update(h.id, { target: minutes, name: sleepHabitName(minutes), updatedAt: nowIso() });
  }
}

// ---- Időpont, kihagyás oka, kiváltó okok ----

export function setEntryTime(habitId: string, date: string, time: string | null): Promise<Undo> {
  return upsertEntry(habitId, date, () => ({ time }));
}

/** Kihagyás oka egy koppintással: az érték 0 lesz, az ok rögzül (újbóli koppintásra törlődik). */
export function setSkipReason(habitId: string, date: string, reason: string | null): Promise<Undo> {
  return upsertEntry(habitId, date, () => ({ value: 0, skipReason: reason }));
}

export function setTriggers(habitId: string, date: string, triggers: string[]): Promise<Undo> {
  return upsertEntry(habitId, date, () => ({ triggers }));
}

export const DEFAULT_SKIP_REASONS = ['Fáradt voltam', 'Nem volt időm', 'Elfelejtettem', 'Beteg voltam', 'Nem volt kedvem'];
export const DEFAULT_TRIGGERS = ['Stressz', 'Társaság', 'Unalom', 'Kávé', 'Fáradtság', 'Rossz hangulat'];
