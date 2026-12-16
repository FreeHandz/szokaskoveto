// Automatikusan számolt szokások: lefekvés és ébredés időben, alvás legalább X óra.
// Forrás: elsősorban a Garmin-adat (healthDaily), ha nincs, a reggeli check-in.
//
// Dátumozás: a reggeli bejegyzés és a Garmin-sor az ébredés napjára szól (az előző éjszakáról).
// - Lefekvés időben (D nap): a D → D+1 éjszaka lefekvése, vagyis a D+1 napi rekord elalvási ideje.
// - Ébredés időben (D nap): a D napi ébredési idő.
// - Alvás legalább X óra (D nap): a D napi rekord alvásideje (a D-t megelőző éjszaka).
import type { Habit, HealthDaily, JournalEntry } from '../../db/types';
import { addDays, parseHHmm } from '../../lib/day';
import type { ValueMap } from './logic';

export type AutoKind = 'bedtimeOnTime' | 'wakeOnTime' | 'sleepAtLeast';

export const AUTO_HABITS: Record<AutoKind, { name: string; description: string; icon: string; timeOfDay: Habit['timeOfDay'] }> = {
  bedtimeOnTime: {
    name: 'Lefekvés időben',
    description: 'A lefekvés az előző 14 nap mediánjához képest ±30 percen belül van.',
    icon: '🌙',
    timeOfDay: 'evening',
  },
  wakeOnTime: {
    name: 'Ébredés időben',
    description: 'Az ébredés az előző 14 nap mediánjához képest ±30 percen belül van.',
    icon: '⏰',
    timeOfDay: 'morning',
  },
  sleepAtLeast: {
    name: 'Alvás legalább 7 óra',
    description: 'Az alvásidő eléri a beállított óraszámot.',
    icon: '😴',
    timeOfDay: 'morning',
  },
};

export const ON_TIME_TOLERANCE = 30;
export const MEDIAN_WINDOW = 14;
/** Ennyi korábbi adat kell a mediánhoz; kevesebbnél az érték hiányzik. */
export const MIN_HISTORY = 3;

export interface SleepRecord {
  bedTime: string | null;
  wakeTime: string | null;
  sleepMinutes: number | null;
}

/** Napi alvási adatok: mezőnként a Garmin-adat elsőbbséget élvez a check-innel szemben. */
export function sleepRecords(health: HealthDaily[], morning: JournalEntry[]): Map<string, SleepRecord> {
  const out = new Map<string, SleepRecord>();
  for (const m of morning) {
    if (m.deletedAt || m.kind !== 'morning') continue;
    out.set(m.date, { bedTime: m.bedTime, wakeTime: m.wakeTime, sleepMinutes: null });
  }
  for (const h of health) {
    if (h.deletedAt) continue;
    const prev = out.get(h.date);
    out.set(h.date, {
      bedTime: h.bedTime ?? prev?.bedTime ?? null,
      wakeTime: h.wakeTime ?? prev?.wakeTime ?? null,
      sleepMinutes: h.sleepMinutes ?? null,
    });
  }
  // Alvásidő a check-in időpontjaiból, ha nincs Garmin-adat (ágyban töltött idő).
  for (const [, r] of out) {
    if (r.sleepMinutes === null && r.bedTime && r.wakeTime) {
      const b = parseHHmm(r.bedTime);
      const w = parseHHmm(r.wakeTime);
      if (b !== null && w !== null) r.sleepMinutes = (w - b + 1440) % 1440;
    }
  }
  return out;
}

/** Lefekvési idő percben délhez mérve, hogy az éjfél körüli idők összevethetők legyenek. */
export function bedMinutes(hhmm: string): number | null {
  const m = parseHHmm(hhmm);
  return m === null ? null : (m - 720 + 1440) % 1440;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function onTime(records: Map<string, SleepRecord>, recordDate: string, pick: (r: SleepRecord) => number | null): number | undefined {
  const r = records.get(recordDate);
  const v = r ? pick(r) : null;
  if (v === null || v === undefined) return undefined;
  const history: number[] = [];
  for (let i = 1; i <= MEDIAN_WINDOW; i++) {
    const p = records.get(addDays(recordDate, -i));
    const x = p ? pick(p) : null;
    if (x !== null && x !== undefined) history.push(x);
  }
  if (history.length < MIN_HISTORY) return undefined;
  return Math.abs(v - median(history)) <= ON_TIME_TOLERANCE ? 1 : 0;
}

/** Az automatikus szokás értéke egy napra (1/0), vagy undefined, ha nincs elég adat. */
export function autoValue(habit: Habit, records: Map<string, SleepRecord>, date: string): number | undefined {
  switch (habit.auto as AutoKind) {
    case 'bedtimeOnTime':
      return onTime(records, addDays(date, 1), (r) => (r.bedTime ? bedMinutes(r.bedTime) : null));
    case 'wakeOnTime':
      return onTime(records, date, (r) => (r.wakeTime ? parseHHmm(r.wakeTime) : null));
    case 'sleepAtLeast': {
      const m = records.get(date)?.sleepMinutes;
      if (m === null || m === undefined) return undefined;
      return m >= (habit.target ?? 420) ? 1 : 0;
    }
    default:
      return undefined;
  }
}

/** Minden napra, amelyre van adat. */
export function autoValues(habit: Habit, records: Map<string, SleepRecord>): ValueMap {
  const out: ValueMap = new Map();
  const dates = new Set<string>();
  for (const d of records.keys()) {
    dates.add(d);
    if (habit.auto === 'bedtimeOnTime') dates.add(addDays(d, -1));
  }
  for (const d of dates) {
    const v = autoValue(habit, records, d);
    if (v !== undefined) out.set(d, v);
  }
  return out;
}

/** Rövid magyarázat a kártyára: mi az adat és mihez mérte. */
export function autoExplain(habit: Habit, records: Map<string, SleepRecord>, date: string): string {
  const kind = habit.auto as AutoKind;
  if (kind === 'sleepAtLeast') {
    const m = records.get(date)?.sleepMinutes;
    const t = habit.target ?? 420;
    return m === null || m === undefined ? 'nincs alvásadat' : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} alvás (cél: ${t / 60} ó)`;
  }
  const recordDate = kind === 'bedtimeOnTime' ? addDays(date, 1) : date;
  const r = records.get(recordDate);
  const time = kind === 'bedtimeOnTime' ? r?.bedTime : r?.wakeTime;
  if (!time) return kind === 'bedtimeOnTime' ? 'a lefekvés a másnapi reggeli adatból derül ki' : 'nincs ébredési idő';
  const v = autoValue(habit, records, date);
  return v === undefined ? `${time} · még kevés a korábbi adat` : `${time} · ${v ? 'időben' : 'eltér a szokásostól'}`;
}
