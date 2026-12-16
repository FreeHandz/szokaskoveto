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

/** Saját címkék a beállításokban (szinkronizált) – a címke azonosítója „c:” + a neve. */
export const MEAL_CUSTOM_TAGS_KEY = 'mealCustomTags';
export const CUSTOM_TAG_PREFIX = 'c:';
const BUILTIN_TAG_LABEL = new Map(MEAL_TAGS);

export function customTagId(label: string): string {
  return CUSTOM_TAG_PREFIX + label.trim();
}

/** Bármely tárolt címke-azonosító megjelenítendő neve (törölt saját címkénél is). */
export function mealTagLabel(id: string): string {
  return BUILTIN_TAG_LABEL.get(id) ?? (id.startsWith(CUSTOM_TAG_PREFIX) ? id.slice(CUSTOM_TAG_PREFIX.length) : id);
}
