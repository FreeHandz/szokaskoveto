// Szokások tiszta logikája: ütemezés, teljesítés, sorozatok, statisztika, formázás.
// UI és adatbázis nélkül, teljes egységteszt-lefedettséggel.
import type { Habit } from '../../db/types';
import { addDays, daysBetween, logicalDate, startOfWeek, weekdayIndex } from '../../lib/day';

/** Dátum → érték (igen/nem: 0/1, mennyiség: szám, idő: másodperc). */
export type ValueMap = Map<string, number>;

const EPS = 1e-9;

export function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** A szokás első napja: a létrehozás logikai napja, vagy a legkorábbi bejegyzés, ha az korábbi. */
export function habitStartDate(habit: Habit, values?: ValueMap, boundary?: string): string {
  let start = logicalDate(new Date(habit.createdAt), boundary);
  if (values) for (const d of values.keys()) if (d < start) start = d;
  return start;
}

/** Ütemezés szerint szóba jön-e az adott nap (timesPerWeek: minden nap). */
export function isScheduledDay(habit: Habit, date: string): boolean {
  const s = habit.schedule;
  if (s.kind === 'days') return s.days.includes(weekdayIndex(date));
  return true;
}

/** Az adott napra „csinálta-e” (építendőnél) vagy „előfordult-e” (kerülendőnél). */
export function didIt(value: number | undefined): boolean {
  return (value ?? 0) > EPS;
}

/** Sikeres-e a nap. Kerülendőnél akkor, ha nem fordult elő. Minimum cél esetén már az is siker. */
export function isDayDone(habit: Habit, value: number | undefined): boolean {
  if (habit.polarity === 'avoid') return !didIt(value);
  // Semlegesnél nincs cél: a „teljesült nap” egyszerűen az, amikor előfordult.
  if (habit.polarity === 'neutral') return didIt(value);
  const v = value ?? 0;
  if (habit.type === 'binary') return v >= 1 - EPS;
  if (habit.targetPeriod === 'day' && (habit.minTarget || habit.target)) return v >= (habit.minTarget || habit.target)! - EPS;
  return v > EPS;
}

/** Elérte-e az ideális (teljes) napi célt; minimum nélkül ugyanaz, mint az isDayDone. */
export function isIdealReached(habit: Habit, value: number | undefined): boolean {
  if (habit.polarity !== 'build' || habit.type === 'binary' || !habit.target || habit.targetPeriod !== 'day') return isDayDone(habit, value);
  return (value ?? 0) >= habit.target - EPS;
}

/** Szabadnapok (beteg, utazás, szabadság, pihenő): a sorozatot nem szakítják meg, az arányba nem számítanak. */
export type OffDays = ReadonlySet<string>;
const NO_OFF: OffDays = new Set();

export interface WeekStats {
  /** Hány napon csinálta a héten (hétfőtől az adott napig). */
  count: number;
  /** A heti összeg (mennyiség/idő). */
  sum: number;
  /** A hét értékei (automatikus szokásokhoz). */
  values?: ValueMap;
}

export function weekStats(habit: Habit, values: ValueMap, date: string): WeekStats {
  let count = 0;
  let sum = 0;
  for (let d = startOfWeek(date); d <= date; d = addDays(d, 1)) {
    const v = values.get(d);
    if (habit.polarity === 'build' ? isDayDone(habit, v) && didIt(v) : didIt(v)) count++;
    sum += v ?? 0;
  }
  return { count, sum: round(sum), values };
}

/** Zöld legyen-e a kártya: elérte a célt (kerülendőnél: aznap nem fordult elő). */
export function goalReached(habit: Habit, value: number | undefined, week: WeekStats): boolean {
  if (habit.polarity === 'neutral') return false; // semleges: nincs cél, nincs színezés
  if (habit.polarity === 'avoid') return !didIt(value);
  if (habit.targetPeriod === 'week' && habit.target && habit.type !== 'binary') return week.sum >= habit.target - EPS;
  return isDayDone(habit, value);
}

/** Esedékes-e a Ma listán, vagy a „Nem mai” csoportba kerül. */
export function isDueOn(habit: Habit, date: string, value: number | undefined, week: WeekStats): boolean {
  const s = habit.schedule;
  if (s.kind === 'days') return s.days.includes(weekdayIndex(date));
  if (s.kind === 'timesPerWeek') {
    // A heti cél teljesülése után csak akkor marad a listán, ha aznap is megcsinálta.
    return week.count < s.timesPerWeek || didIt(value);
  }
  return true;
}

// ---- Sorozatok ----

export interface Streaks {
  current: number;
  longest: number;
  unit: 'day' | 'week';
  /** Kerülendőnél az utolsó előfordulás napja. */
  lastOccurrence: string | null;
}

export function computeStreaks(habit: Habit, values: ValueMap, today: string, start: string, off: OffDays = NO_OFF): Streaks {
  if (start > today) return { current: 0, longest: 0, unit: 'day', lastOccurrence: null };

  if (habit.polarity === 'avoid') {
    const occurrences = [...values.entries()]
      .filter(([d, v]) => didIt(v) && d >= start && d <= today)
      .map(([d]) => d)
      .sort();
    const last = occurrences.length ? occurrences[occurrences.length - 1] : null;
    const current = last ? daysBetween(last, today) : daysBetween(start, today) + 1;
    let longest = current;
    if (occurrences.length) {
      longest = Math.max(longest, daysBetween(start, occurrences[0]));
      for (let i = 1; i < occurrences.length; i++) {
        longest = Math.max(longest, daysBetween(occurrences[i - 1], occurrences[i]) - 1);
      }
    }
    return { current, longest, unit: 'day', lastOccurrence: last };
  }

  if (habit.schedule.kind === 'timesPerWeek') {
    const n = habit.schedule.timesPerWeek;
    let run = 0;
    let longest = 0;
    const thisWeek = startOfWeek(today);
    for (let w = startOfWeek(start); w <= thisWeek; w = addDays(w, 7)) {
      const end = w === thisWeek ? today : addDays(w, 6);
      const { count } = weekStats(habit, values, end);
      let offInWeek = 0;
      for (let d = w; d <= addDays(w, 6); d = addDays(d, 1)) if (off.has(d)) offInWeek++;
      const need = Math.ceil((n * (7 - offInWeek)) / 7);
      if (count >= need) {
        run++;
        longest = Math.max(longest, run);
      } else if (w !== thisWeek) {
        run = 0;
      }
    }
    return { current: run, longest, unit: 'week', lastOccurrence: null };
  }

  let run = 0;
  let longest = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (!isScheduledDay(habit, d)) continue;
    if (off.has(d) && !didIt(values.get(d))) continue;
    if (isDayDone(habit, values.get(d))) {
      run++;
      longest = Math.max(longest, run);
    } else if (d !== today) {
      // A mai nap még folyamatban van, nem szakítja meg a sorozatot.
      run = 0;
    }
  }
  return { current: run, longest, unit: 'day', lastOccurrence: null };
}

// ---- Teljesítési arány ----

export interface Rate {
  done: number;
  total: number;
  rate: number;
}

/** Teljesítési arány az utolsó `days` napban (a szokás kezdete előtti napok nélkül). */
export function completionRate(habit: Habit, values: ValueMap, today: string, start: string, days: number, off: OffDays = NO_OFF): Rate | null {
  const from = [addDays(today, -(days - 1)), start].sort()[1];
  if (from > today) return null;
  let done = 0;
  let total = 0;
  if (habit.schedule.kind === 'timesPerWeek' && habit.polarity === 'build') {
    for (let d = from; d <= today; d = addDays(d, 1)) if (isDayDone(habit, values.get(d))) done++;
    const span = daysBetween(from, today) + 1;
    total = Math.max(1, Math.round((habit.schedule.timesPerWeek * span) / 7));
    return { done: Math.min(done, total), total, rate: Math.min(1, done / total) };
  }
  for (let d = from; d <= today; d = addDays(d, 1)) {
    if (!isScheduledDay(habit, d)) continue;
    if (off.has(d) && !didIt(values.get(d))) continue;
    const ok = isDayDone(habit, values.get(d));
    // A ma még nem teljesített nap nem számít bele (folyamatban van).
    if (d === today && !ok && habit.polarity !== 'avoid') continue;
    total++;
    if (ok) done++;
  }
  return total ? { done, total, rate: done / total } : null;
}

// ---- Hőtérkép ----

/** 0–4 erősség a célhoz viszonyítva; kerülendőnél előforduláskor -1. */
export function heatLevel(habit: Habit, value: number | undefined): number {
  if (habit.polarity === 'avoid') return didIt(value) ? -1 : 0;
  const v = value ?? 0;
  if (v <= EPS) return 0;
  if (habit.type === 'binary') return 4;
  const dailyTarget = habit.target ? (habit.targetPeriod === 'week' ? habit.target / 7 : habit.target) : null;
  if (!dailyTarget) return 4;
  return Math.max(1, Math.min(4, Math.ceil((v / dailyTarget) * 4 - EPS)));
}

/** Heti átlag (napi érték átlaga) az utolsó `weeks` hétre, a kezdet előtti napok nélkül. */
export function weeklyAverages(values: ValueMap, today: string, start: string, weeks: number) {
  const out: { week: string; average: number | null }[] = [];
  const first = addDays(startOfWeek(today), -7 * (weeks - 1));
  for (let w = first; w <= today; w = addDays(w, 7)) {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i);
      if (d < start || d > today) continue;
      sum += values.get(d) ?? 0;
      n++;
    }
    out.push({ week: w, average: n ? round(sum / n) : null });
  }
  return out;
}

// ---- Bevitel és formázás ----

const nf = (digits: number) => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: digits });

export function formatAmount(n: number): string {
  return nf(2).format(round(n));
}

/** „1,25” vagy „1.25” → 1.25; hibás vagy negatív bemenetre null. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** „45” → 45 perc, „1:30” → 1 óra 30 perc, „1,5” → 1,5 perc. Másodpercet ad. */
export function parseDurationInput(text: string): number | null {
  const t = text.trim();
  const hm = /^(\d+):(\d{1,2})$/.exec(t);
  if (hm) {
    const m = Number(hm[2]);
    if (m > 59) return null;
    return (Number(hm[1]) * 60 + m) * 60;
  }
  const minutes = parseAmount(t);
  return minutes === null ? null : Math.round(minutes * 60);
}

/** Másodperc → kézi szerkesztéshez: „45” vagy „1:30”. */
export function durationToInput(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) return String(totalMin);
  return `${Math.floor(totalMin / 60)}:${String(totalMin % 60).padStart(2, '0')}`;
}

/** Másodperc → perc (lefelé kerekítve), kijelzéshez. */
export function minutesOf(seconds: number): number {
  return Math.floor(seconds / 60 + EPS);
}

/** Futó stopper: „4:05” vagy „1:04:05”. */
export function formatStopwatch(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Érték kijelzése a szokás mértékegységével: „1,25 l”, „35 perc”, „kész”. */
export function formatValue(habit: Habit, value: number): string {
  if (habit.type === 'duration') return `${minutesOf(value)} perc`;
  if (habit.type === 'quantity') return `${formatAmount(value)}${habit.unit ? ` ${habit.unit}` : ''}`;
  return value >= 1 ? 'igen' : 'nem';
}

/** Haladás szövege: „1,25 / 2 l”, „35 / 45 perc”. */
export function formatProgress(habit: Habit, value: number, weekSum: number): string {
  const weekly = habit.targetPeriod === 'week' && !!habit.target;
  const v = weekly ? weekSum : value;
  if (habit.type === 'duration') {
    const t = habit.target ? ` / ${minutesOf(habit.target)}` : '';
    return `${minutesOf(v)}${t} perc${weekly ? ' a héten' : ''}`;
  }
  const unit = habit.unit ? ` ${habit.unit}` : '';
  const t = habit.target ? ` / ${formatAmount(habit.target)}` : '';
  return `${formatAmount(v)}${t}${unit}${weekly ? ' a héten' : ''}`;
}

/** Haladási arány 0–1 a sávhoz; cél nélkül null. */
export function progressRatio(habit: Habit, value: number, weekSum: number): number | null {
  if (!habit.target || habit.type === 'binary') return null;
  const v = habit.targetPeriod === 'week' ? weekSum : value;
  return Math.max(0, Math.min(1, v / habit.target));
}

export const TIME_OF_DAY_LABELS: Record<Habit['timeOfDay'], string> = {
  morning: 'Reggel',
  day: 'Napközben',
  evening: 'Este',
  anytime: 'Bármikor',
};

export const WEEKDAY_SHORT = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];

export function describeSchedule(habit: Habit): string {
  const s = habit.schedule;
  if (s.kind === 'daily') return 'minden nap';
  if (s.kind === 'timesPerWeek') return `heti ${s.timesPerWeek}×`;
  if (s.days.length === 7) return 'minden nap';
  return s.days
    .slice()
    .sort()
    .map((d) => WEEKDAY_SHORT[d])
    .join(', ');
}

// ---- Mérföldkövek ----

export const DAY_MILESTONES = [7, 30, 100, 200, 365, 500, 1000];
export const HOUR_MILESTONES = [10, 25, 50, 100, 250, 500, 1000];

export interface Milestones {
  days: number;
  /** Idő alapú szokásnál az összes óra. */
  hours: number | null;
  reached: string[];
  next: string | null;
}

/** Hány napon teljesült összesen (nem sorozat), és idő alapú szokásnál hány óra gyűlt össze. */
export function milestones(habit: Habit, values: ValueMap): Milestones {
  let days = 0;
  let seconds = 0;
  for (const v of values.values()) {
    if (habit.polarity === 'build' && isDayDone(habit, v)) days++;
    seconds += v;
  }
  const hours = habit.type === 'duration' ? seconds / 3600 : null;
  const reached: string[] = [];
  let next: string | null = null;
  if (habit.polarity === 'build') {
    for (const m of DAY_MILESTONES) if (days >= m) reached.push(`${m} nap`);
    const nd = DAY_MILESTONES.find((m) => m > days);
    if (nd) next = `${nd} nap (még ${nd - days})`;
  }
  if (hours !== null) {
    for (const m of HOUR_MILESTONES) if (hours >= m) reached.push(`${m} óra`);
    const nh = HOUR_MILESTONES.find((m) => m > hours);
    if (nh) next = (next ? next + ' · ' : '') + `${nh} óra (még ${Math.ceil(nh - hours)})`;
  }
  return { days, hours, reached, next };
}

/** Az épp most elért mérföldkő (előtte–utána összevetés), vagy null. */
export function newMilestone(habit: Habit, before: ValueMap, after: ValueMap): string | null {
  const a = milestones(habit, before).reached;
  const b = milestones(habit, after).reached;
  const fresh = b.filter((x) => !a.includes(x));
  return fresh.length ? fresh[fresh.length - 1] : null;
}

/** Késő esti-e a bejelölés (az alvásra gyakorolt hatás vizsgálatához). */
export const LATE_FROM = '18:00';
