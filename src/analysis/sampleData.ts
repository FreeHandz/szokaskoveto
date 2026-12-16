// Realisztikus mintaadat beépített összefüggésekkel (fejlesztői mód, és az elemzés tesztjei).
// Minden rekord `sample: true`, így soha nem kerül a mentésbe, és egy gombbal eltávolítható.
import type { Habit, HabitEntry, HealthDaily, JournalEntry, JournalMetric, Tag, Todo } from '../db/types';
import { addDays, formatHHmm, weekdayIndex } from '../lib/day';

/** Determinisztikus álvéletlen (mulberry32), hogy a tesztek ismételhetők legyenek. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

export interface SampleSet {
  habits: Habit[];
  habitEntries: HabitEntry[];
  journalEntries: JournalEntry[];
  healthDaily: HealthDaily[];
  todos: Todo[];
}

/** A beépített összefüggések leírása (a fejlesztői gomb mellett és a tesztekben). */
export const SAMPLE_EFFECTS = [
  'Alkohol → másnap alacsonyabb energia, hangulat és HRV',
  'Edzés → aznap jobb hangulat és fizikai állapot',
  'Késő képernyőhasználat → rosszabb alvásminőség másnap reggel, később lefekvés',
  'Több alvás → több energia',
];

export function generateSample(days: number, today: string, metrics: JournalMetric[], tags: Tag[], seed = 42): SampleSet {
  const r = rng(seed);
  const ts = new Date(`${addDays(today, -days)}T12:00:00Z`).toISOString();
  const base = (id: string) => ({ id, createdAt: ts, updatedAt: ts, deletedAt: null, sample: true as const });
  const habit = (id: string, name: string, patch: Partial<Habit>): Habit => ({
    ...base(id),
    name,
    type: 'binary',
    polarity: 'build',
    unit: null,
    step: null,
    target: null,
    targetPeriod: 'day',
    schedule: { kind: 'daily' },
    timeOfDay: 'anytime',
    color: '#5f6b7a',
    icon: null,
    order: 900,
    archivedAt: null,
    auto: null,
    ...patch,
  });
  const habits = [
    habit('sample-habit-alcohol', 'Alkohol (minta)', { polarity: 'avoid', icon: '🍷', timeOfDay: 'evening', order: 901 }),
    habit('sample-habit-workout', 'Edzés (minta)', { icon: '🏃', order: 902, schedule: { kind: 'timesPerWeek', timesPerWeek: 3 } }),
    habit('sample-habit-piano', 'Zongora (minta)', { type: 'duration', target: 1800, icon: '🎹', order: 903 }),
    habit('sample-habit-water', 'Víz (minta)', { type: 'quantity', unit: 'l', step: 0.25, target: 2, icon: '💧', order: 904 }),
  ];
  const metric = (name: string) => metrics.find((m) => m.name === name && !m.deletedAt);
  const tag = (name: string) => tags.find((t) => t.name === name && !t.deletedAt);
  const mood = metric('Hangulat');
  const energy = metric('Energia');
  const physical = metric('Fizikai állapot');
  const stress = metric('Stressz');
  const focus = metric('Fókusz');
  const satisfaction = metric('Elégedettség a nappal');
  const sleepQ = metric('Alvás minősége');
  const wakeEnergy = metric('Energia ébredéskor');
  const screen = tag('Késő képernyőhasználat');
  const bigDay = tag('Nagy munkanap');
  const headache = tag('Fejfájás');

  const out: SampleSet = { habits, habitEntries: [], journalEntries: [], healthDaily: [], todos: [] };
  const clamp = (x: number) => Math.max(1, Math.min(5, Math.round(x)));
  let prev = { alcohol: 0, screen: 0, workout: 0 };
  let n = 0;
  for (let i = days; i >= 1; i--) {
    const d = addDays(today, -i);
    const weekend = weekdayIndex(d) >= 5;
    const skip = r() < 0.08; // néha kimarad egy nap
    const alcohol = r() < (weekend ? 0.45 : 0.18) ? 1 : 0;
    const workout = r() < 0.45 ? 1 : 0;
    const scr = r() < 0.3 ? 1 : 0;
    const big = !weekend && r() < 0.3 ? 1 : 0;
    const piano = r() < 0.75 ? Math.round(10 + r() * 50) : 0;
    const water = Math.round((1 + r() * 1.5) * 4) / 4;
    // Az előző éjszaka (a D napi rekord) a tegnapi képernyőzéstől és alkoholtól függ.
    const sleepMin = Math.round(435 + gauss(r) * 35 - prev.screen * 30 - prev.alcohol * 15);
    const bed = 23 * 60 + 5 + Math.round(gauss(r) * 20 + prev.screen * 45);
    const wake = (bed + sleepMin + 15) % 1440;

    if (!skip) {
      const id = () => `sample-${++n}`;
      out.habitEntries.push(
        { ...base(id()), habitId: habits[0].id, date: d, value: alcohol, note: null },
        { ...base(id()), habitId: habits[1].id, date: d, value: workout, note: null },
        { ...base(id()), habitId: habits[2].id, date: d, value: piano * 60, note: null },
        { ...base(id()), habitId: habits[3].id, date: d, value: water, note: null },
      );
      const sleepH = sleepMin / 60;
      const ratings: Record<string, number> = {};
      const set = (m: JournalMetric | undefined, v: number) => m && (ratings[m.id] = clamp(v));
      set(mood, 3.4 + workout * 0.7 - prev.alcohol * 0.5 + gauss(r) * 0.6);
      set(energy, 3.4 - prev.alcohol * 1.0 + (sleepH - 7.2) * 0.5 + gauss(r) * 0.55);
      set(physical, 3.3 + workout * 0.8 + gauss(r) * 0.6);
      set(stress, 2.6 + big * 0.9 + gauss(r) * 0.7);
      set(focus, 3.2 + gauss(r) * 0.8);
      set(satisfaction, 3.3 + workout * 0.3 + gauss(r) * 0.8);
      const tagIds = [scr && screen?.id, big && bigDay?.id, r() < 0.06 && headache?.id].filter((x): x is string => !!x);
      if (r() < 0.92) out.journalEntries.push({ ...base(id()), date: d, kind: 'evening', ratings, tagIds, text: '', bedTime: null, wakeTime: null });
      const mr: Record<string, number> = {};
      if (sleepQ) mr[sleepQ.id] = clamp(3.4 - prev.screen * 0.9 - prev.alcohol * 0.4 + gauss(r) * 0.6);
      if (wakeEnergy) mr[wakeEnergy.id] = clamp(3.2 + (sleepH - 7.2) * 0.6 + gauss(r) * 0.6);
      if (r() < 0.85) out.journalEntries.push({ ...base(id()), date: d, kind: 'morning', ratings: mr, tagIds: [], text: '', bedTime: null, wakeTime: null });
      out.healthDaily.push({
        ...base(id()),
        date: d,
        sleepMinutes: sleepMin,
        sleepScore: Math.max(20, Math.min(100, Math.round(78 + (sleepH - 7.2) * 8 - prev.alcohol * 9 + gauss(r) * 6))),
        bedTime: formatHHmm(bed % 1440),
        wakeTime: formatHHmm(wake),
        restingHr: Math.round(52 + prev.alcohol * 3 + gauss(r) * 2),
        hrv: Math.round(48 - prev.alcohol * 8 + prev.workout * 2 + gauss(r) * 5),
        avgStress: Math.round(28 + big * 9 + gauss(r) * 6),
        bodyBatteryMax: Math.round(Math.max(10, Math.min(100, 80 - prev.alcohol * 10 + gauss(r) * 8))),
        steps: Math.round(Math.max(800, 6500 + workout * 3500 + gauss(r) * 2000)),
        sources: {},
      });
      const done = Math.max(0, Math.round(2.5 + big * 1.5 + gauss(r) * 1.2));
      for (let k = 0; k < done; k++) {
        const at = new Date(`${d}T${String(9 + k).padStart(2, '0')}:30:00+01:00`).toISOString();
        out.todos.push({
          ...base(id()),
          title: `Minta teendő ${n}`,
          status: 'done',
          bucket: 'today',
          dueDate: null,
          priority: 'normal',
          order: k,
          completedAt: at,
        });
      }
    }
    prev = { alcohol, screen: scr, workout };
  }
  return out;
}
