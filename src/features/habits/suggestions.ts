import { createHabit, defaultHabitInput, HABIT_COLORS, type HabitInput } from '../../db/habits';

export interface Suggestion {
  key: string;
  label: string;
  description: string;
  input: HabitInput;
}

const base = defaultHabitInput();

export const SUGGESTIONS: Suggestion[] = [
  {
    key: 'sleep',
    label: 'Időben lefekvés',
    description: 'igen/nem, este',
    input: { ...base, name: 'Időben lefekvés', timeOfDay: 'evening', icon: '🛏️', color: HABIT_COLORS[1] },
  },
  {
    key: 'workout',
    label: 'Edzés',
    description: 'igen/nem, heti 3×',
    input: { ...base, name: 'Edzés', schedule: { kind: 'timesPerWeek', timesPerWeek: 3 }, icon: '🏃', color: HABIT_COLORS[3] },
  },
  {
    key: 'piano',
    label: 'Zongoragyakorlás',
    description: 'idő, napi 30 perc',
    input: { ...base, name: 'Zongoragyakorlás', type: 'duration', unit: 'perc', target: 30 * 60, timeOfDay: 'day', icon: '🎹', color: HABIT_COLORS[2] },
  },
  {
    key: 'water',
    label: 'Víz',
    description: 'mennyiség, napi 2 l',
    input: { ...base, name: 'Víz', type: 'quantity', unit: 'l', step: 0.25, target: 2, icon: '💧', color: HABIT_COLORS[5] },
  },
  {
    key: 'protein',
    label: 'Fehérje',
    description: 'gramm, ideálisan 140, minimum 100',
    input: { ...base, name: 'Fehérje', type: 'quantity', unit: 'g', step: 20, target: 140, minTarget: 100, icon: '🍗', color: HABIT_COLORS[4], why: 'Izomépítéshez kell az alapanyag.' },
  },
  {
    key: 'weight',
    label: 'Testsúly',
    description: 'heti egyszeri mérés, kg',
    input: { ...base, name: 'Testsúly', type: 'quantity', unit: 'kg', step: 0.1, schedule: { kind: 'timesPerWeek', timesPerWeek: 1 }, timeOfDay: 'morning', measure: true, icon: '⚖️', color: HABIT_COLORS[7] },
  },
  {
    key: 'alcohol',
    label: 'Alkohol',
    description: 'kerülendő, igen/nem',
    input: { ...base, name: 'Alkohol', polarity: 'avoid', timeOfDay: 'evening', icon: '🍷', color: HABIT_COLORS[6] },
  },
  {
    key: 'smoking',
    label: 'Dohányzás',
    description: 'kerülendő, szálban',
    input: { ...base, name: 'Dohányzás', polarity: 'avoid', type: 'quantity', unit: 'szál', step: 1, icon: '🚭', color: HABIT_COLORS[7] },
  },
];

export async function addSuggestions(keys: string[]): Promise<number> {
  let n = 0;
  for (const s of SUGGESTIONS) {
    if (keys.includes(s.key)) {
      await createHabit(s.input);
      n++;
    }
  }
  return n;
}
