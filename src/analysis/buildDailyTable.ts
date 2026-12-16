// Napi táblázat: egy sor = egy nap, egy oszlop = egy változó (SPEC.md → Elemzés, 1. pont).
// Tiszta függvény: csak a bemeneti adatokból számol, így Web Workerben és tesztben is fut.
import type { Habit, HabitEntry, HealthDaily, JournalEntry, JournalMetric, Tag, Todo } from '../db/types';
import { addDays, parseHHmm, weekdayIndex } from '../lib/day';
import { autoValues, bedMinutes, median, sleepRecords, type SleepRecord } from '../features/habits/auto';
import { habitStartDate, isScheduledDay, LATE_FROM } from '../features/habits/logic';
import { completedPerDay } from '../features/todos/logic';

export interface RawData {
  habits: Habit[];
  habitEntries: HabitEntry[];
  journalEntries: JournalEntry[];
  journalMetrics: JournalMetric[];
  tags: Tag[];
  healthDaily: HealthDaily[];
  todos: Todo[];
  dayBoundary: string;
  today: string;
  /** Szabadnapok: ezek a napok kimaradnak az elemzésből. */
  dayOffs?: Record<string, string>;
  /** A saját napi pontszámot alkotó naplóskálák. */
  dayScoreMetrics?: string[];
}

export type VarKind = 'binary' | 'numeric';
export type VarGroup = 'habit' | 'tag' | 'journal' | 'health' | 'computed';

export interface VariableDef {
  id: string;
  label: string;
  kind: VarKind;
  group: VarGroup;
  /** Előzményként vizsgálható (0/1: csoport-összehasonlítás, szám: korreláció). */
  antecedent: boolean;
  /** Eredményként vizsgálható. */
  outcome: boolean;
  /** Fordított skála: a nagyobb érték rosszabb. */
  invert?: boolean;
  unit?: string;
  /** Egy forrásból származó változók egymással nem kerülnek összevetésre (pl. alvás ↔ „alvás legalább 7 óra”). */
  source?: string;
  /** Kerülendő szokás (a mondatokhoz). */
  avoid?: boolean;
  /** A szokás azonosítója (szűréshez és a részletes nézet linkjéhez). */
  habitId?: string;
  /** Reggeli bejegyzés (az előző éjszakáról szól). */
  morning?: boolean;
}

export interface DailyTable {
  dates: string[];
  variables: VariableDef[];
  /** változó id → értékek a `dates` sorrendjében (null = hiányzik). */
  values: Record<string, (number | null)[]>;
}

const HEALTH_VARS: Array<{ key: keyof HealthDaily; label: string; unit: string; invert?: boolean; scale?: number; source?: string }> = [
  { key: 'sleepMinutes', label: 'Alvásidő', unit: 'óra', scale: 1 / 60, source: 'sleep' },
  { key: 'sleepScore', label: 'Alvási pontszám', unit: 'pont', source: 'sleep' },
  { key: 'restingHr', label: 'Nyugalmi pulzus', unit: 'bpm', invert: true },
  { key: 'hrv', label: 'HRV', unit: 'ms' },
  { key: 'avgStress', label: 'Átlagos stressz (Garmin)', unit: 'pont', invert: true },
  { key: 'bodyBatteryMax', label: 'Body Battery max.', unit: 'pont' },
  { key: 'steps', label: 'Lépések', unit: 'lépés' },
];

/** Minden nap, amelyre bármilyen adatbevitel történt (szokás, napló, egészség, teendő). */
function activeDays(raw: RawData, completed: Map<string, number>): Set<string> {
  const s = new Set<string>();
  for (const e of raw.habitEntries) if (!e.deletedAt) s.add(e.date);
  for (const e of raw.journalEntries) if (!e.deletedAt) s.add(e.date);
  for (const h of raw.healthDaily) if (!h.deletedAt) s.add(h.date);
  for (const d of completed.keys()) s.add(d);
  return s;
}

function deviationSeries(records: Map<string, SleepRecord>, dates: string[], pick: (r: SleepRecord) => number | null): (number | null)[] {
  return dates.map((d) => {
    const r = records.get(d);
    const v = r ? pick(r) : null;
    if (v === null) return null;
    const hist: number[] = [];
    for (let i = 1; i <= 14; i++) {
      const p = records.get(addDays(d, -i));
      const x = p ? pick(p) : null;
      if (x !== null) hist.push(x);
    }
    return hist.length >= 3 ? Math.round(v - median(hist)) : null;
  });
}

export function buildDailyTable(raw: RawData, from?: string): DailyTable {
  const completed = completedPerDay(raw.todos, raw.dayBoundary);
  const active = activeDays(raw, completed);
  const first = from ?? [...active].sort()[0];
  const dates: string[] = [];
  if (first) for (let d = first; d <= raw.today; d = addDays(d, 1)) dates.push(d);

  const variables: VariableDef[] = [];
  const values: Record<string, (number | null)[]> = {};
  const add = (def: VariableDef, series: (number | null)[]) => {
    if (series.every((v) => v === null)) return;
    variables.push(def);
    values[def.id] = series;
  };

  // ---- Szokások ----
  const entriesByHabit = new Map<string, Map<string, number>>();
  for (const e of raw.habitEntries) {
    if (e.deletedAt) continue;
    if (!entriesByHabit.has(e.habitId)) entriesByHabit.set(e.habitId, new Map());
    entriesByHabit.get(e.habitId)!.set(e.date, e.value);
  }
  const records = sleepRecords(raw.healthDaily, raw.journalEntries);
  for (const h of raw.habits) {
    if (h.deletedAt) continue;
    const isBinary = h.type === 'binary';
    if (h.auto) {
      const av = autoValues(h, records);
      add(
        { id: `habit:${h.id}`, label: h.name, kind: 'binary', group: 'habit', antecedent: true, outcome: false, source: 'sleep', habitId: h.id },
        dates.map((d) => av.get(d) ?? null),
      );
      continue;
    }
    const vals = entriesByHabit.get(h.id) ?? new Map<string, number>();
    const start = habitStartDate(h, vals, raw.dayBoundary);
    const scale = h.type === 'duration' ? 1 / 60 : 1;
    const series = dates.map((d) => {
      const v = vals.get(d);
      if (v !== undefined && v > 0) return isBinary ? 1 : Math.round(v * scale * 100) / 100;
      if (d < start) return null;
      if (h.measure) return null; // mérésnél a kimaradt nap nem 0
      // Hiányzó bejegyzés: 0, ha aznap esedékes volt és volt bármilyen adatbevitel; különben hiányzik.
      if (v === 0 || (isScheduledDay(h, d) && active.has(d))) return 0;
      return null;
    });
    add(
      {
        id: `habit:${h.id}`,
        label: h.name,
        kind: isBinary ? 'binary' : 'numeric',
        group: 'habit',
        antecedent: true,
        outcome: false,
        unit: h.type === 'duration' ? 'perc' : (h.unit ?? undefined),
        avoid: h.polarity === 'avoid',
        habitId: h.id,
      },
      series,
    );
  }

  // ---- Bejelölés időpontja: este (18 után) vagy korábban ----
  for (const h of raw.habits) {
    if (h.deletedAt || h.auto) continue;
    const timed = new Map<string, string>();
    // Több koppintásnál az utolsó számít (volt-e este is).
    for (const e of raw.habitEntries) {
      if (e.deletedAt || e.habitId !== h.id || e.value <= 0) continue;
      const last = e.times?.length ? e.times[e.times.length - 1] : e.time;
      if (last) timed.set(e.date, last);
    }
    if (timed.size < 5) continue;
    const late = (t: string) => t >= LATE_FROM || t < '04:00';
    add(
      { id: `habitLate:${h.id}`, label: `${h.name} este (18 után)`, kind: 'binary', group: 'habit', antecedent: true, outcome: false, avoid: h.polarity === 'avoid', habitId: h.id },
      dates.map((d) => (timed.has(d) ? (late(timed.get(d)!) ? 1 : 0) : null)),
    );
  }

  // ---- Napló ----
  const byDateKind = new Map<string, JournalEntry>();
  for (const e of raw.journalEntries) if (!e.deletedAt) byDateKind.set(`${e.date}|${e.kind}`, e);
  for (const m of raw.journalMetrics) {
    if (m.deletedAt) continue;
    add(
      { id: `metric:${m.id}`, label: m.name, kind: 'numeric', group: 'journal', antecedent: false, outcome: true, invert: m.invert, unit: 'pont', morning: m.kind === 'morning' },
      dates.map((d) => byDateKind.get(`${d}|${m.kind}`)?.ratings[m.id] ?? null),
    );
  }
  // Címkék: 0/1 csak a naplót kitöltő napokon.
  const eveningFilled = (e: JournalEntry | undefined) => !!e && (Object.keys(e.ratings).length > 0 || e.tagIds.length > 0 || e.text.trim() !== '');
  for (const t of raw.tags) {
    if (t.deletedAt) continue;
    const series = dates.map((d) => {
      const e = byDateKind.get(`${d}|evening`);
      return eveningFilled(e) ? (e!.tagIds.includes(t.id) ? 1 : 0) : null;
    });
    if (series.some((v) => v === 1)) add({ id: `tag:${t.id}`, label: t.name, kind: 'binary', group: 'tag', antecedent: true, outcome: false }, series);
  }

  // Napközbeni energia: a gyors mérések napi átlaga.
  add(
    { id: 'computed:energyAvg', label: 'Napközbeni energia', kind: 'numeric', group: 'journal', antecedent: false, outcome: true, unit: 'pont' },
    dates.map((d) => {
      const c = byDateKind.get(`${d}|evening`)?.energyChecks ?? [];
      return c.length ? Math.round((c.reduce((s, x) => s + x.value, 0) / c.length) * 100) / 100 : null;
    }),
  );
  // Saját napi pontszám: a kiválasztott skálák 0–100-ra normált átlaga (fordított skála megfordítva).
  const scoreMetrics = raw.journalMetrics.filter((m) => !m.deletedAt && raw.dayScoreMetrics?.includes(m.id));
  if (scoreMetrics.length) {
    add(
      { id: 'computed:dayScore', label: 'Napi pontszám', kind: 'numeric', group: 'journal', antecedent: false, outcome: true, unit: 'pont' },
      dates.map((d) => dayScoreOf(scoreMetrics, (m) => byDateKind.get(`${d}|${m.kind}`)?.ratings[m.id])),
    );
  }

  // ---- Egészségadatok ----
  const health = new Map<string, HealthDaily>();
  for (const h of raw.healthDaily) if (!h.deletedAt) health.set(h.date, h);
  for (const hv of HEALTH_VARS) {
    add(
      { id: `health:${hv.key}`, label: hv.label, kind: 'numeric', group: 'health', antecedent: true, outcome: true, invert: hv.invert, unit: hv.unit, source: hv.source },
      dates.map((d) => {
        const v = health.get(d)?.[hv.key] as number | null | undefined;
        return v === null || v === undefined ? null : Math.round(v * (hv.scale ?? 1) * 100) / 100;
      }),
    );
  }
  // Ha nincs Garmin-alvásidő, a check-in időpontjaiból számolt idő is alvásidő.
  if (!values['health:sleepMinutes']) {
    add(
      { id: 'health:sleepMinutes', label: 'Alvásidő (check-in)', kind: 'numeric', group: 'health', antecedent: true, outcome: true, unit: 'óra', source: 'sleep' },
      dates.map((d) => {
        const m = records.get(d)?.sleepMinutes;
        return m === null || m === undefined ? null : Math.round((m / 60) * 100) / 100;
      }),
    );
  }

  // ---- Számított ----
  add(
    { id: 'computed:todosDone', label: 'Elvégzett teendők', kind: 'numeric', group: 'computed', antecedent: true, outcome: true, unit: 'db' },
    dates.map((d) => completed.get(d) ?? (active.has(d) ? 0 : null)),
  );
  add(
    { id: 'computed:bedDeviation', label: 'Lefekvés eltérése a szokásostól', kind: 'numeric', group: 'computed', antecedent: true, outcome: false, unit: 'perc', source: 'sleep' },
    // A D napi rekord a D-re virradó éjszaka lefekvése; a D − 1 nap estéjéhez tartozik.
    dates.map((d) => deviationSeries(records, [addDays(d, 1)], (r) => (r.bedTime ? bedMinutes(r.bedTime) : null))[0]),
  );
  add(
    { id: 'computed:wakeDeviation', label: 'Ébredés eltérése a szokásostól', kind: 'numeric', group: 'computed', antecedent: true, outcome: false, unit: 'perc', source: 'sleep' },
    deviationSeries(records, dates, (r) => (r.wakeTime ? parseHHmm(r.wakeTime) : null)),
  );
  values['computed:weekday'] = dates.map((d) => weekdayIndex(d));
  variables.push({ id: 'computed:weekday', label: 'A hét napja', kind: 'numeric', group: 'computed', antecedent: false, outcome: false });
  add({ id: 'computed:weekend', label: 'Hétvége', kind: 'binary', group: 'computed', antecedent: true, outcome: false }, dates.map((d) => (weekdayIndex(d) >= 5 ? 1 : 0)));

  // Szabadnapok: minden érték hiányzik (a hét napja kivételével), így nem torzítják az eredményt.
  if (raw.dayOffs && Object.keys(raw.dayOffs).length) {
    dates.forEach((d, i) => {
      if (!raw.dayOffs![d]) return;
      for (const v of variables) if (v.id !== 'computed:weekday' && v.id !== 'computed:weekend') values[v.id][i] = null;
    });
  }

  return { dates, variables, values };
}

/** Napi pontszám 0–100: a megadott skálák normált átlaga; legalább a skálák fele kell. */
export function dayScoreOf(metrics: JournalMetric[], get: (m: JournalMetric) => number | undefined): number | null {
  const parts: number[] = [];
  for (const m of metrics) {
    const v = get(m);
    if (v === undefined || m.max === m.min) continue;
    const n = (v - m.min) / (m.max - m.min);
    parts.push(m.invert ? 1 - n : n);
  }
  if (!parts.length || parts.length < metrics.length / 2) return null;
  return Math.round((parts.reduce((s, x) => s + x, 0) / parts.length) * 100);
}
