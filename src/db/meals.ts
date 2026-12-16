// Étkezések feliratai és címkéi (függőség nélkül, az elemző háttérszál is használja).
import type { MealKind, MealRating } from './types';

export const MEAL_LABELS: Record<MealKind, string> = { breakfast: 'Reggeli', lunch: 'Ebéd', dinner: 'Vacsora', snack: 'Nasi' };
export const MEAL_RATING_LABELS: Record<MealRating, string> = { good: 'Jó', ok: 'Közepes', poor: 'Gyenge', skipped: 'Kimaradt' };
/** Az étel jellege; az elemzésben napi 0/1 változók. */
export const MEAL_TAGS: Array<[string, string]> = [
  ['protein', 'Fehérjedús'],
  ['veg', 'Zöldség'],
  ['sweet', 'Édesség'],
  ['fast', 'Gyorskaja'],
  ['heavy', 'Nehéz/zsíros'],
  ['overate', 'Túlettem'],
  ['rushed', 'Rohanva ettem'],
];
