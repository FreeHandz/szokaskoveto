// Tünetek és napközbeni érzések segédfüggvényei (függőség nélkül, az elemző háttérszál is használja).
import { eventKey } from './events';
import type { FeelingLog } from './types';

/** A tünetként kezelt eseménynevek beállításkulcsa (név-lista). */
export const SYMPTOMS_SETTING = 'symptoms';

/** Alapértelmezett tünetek, amíg a felhasználó nem szerkeszti a listát. */
export const DEFAULT_SYMPTOMS = ['Erős köhögés', 'Reflux', 'Sóvárgás cigi után'];

export const INTENSITY_LABELS = ['nagyon enyhe', 'enyhe', 'közepes', 'erős', 'nagyon erős'];

/** A tünetlista eseménykulcsai (kis- és nagybetűtől független). */
export function symptomKeys(names: readonly string[] | undefined): Set<string> {
  return new Set((names ?? DEFAULT_SYMPTOMS).map(eventKey).filter(Boolean));
}

export type Valence = 'positive' | 'negative';

/** Választható érzések; a mérleg számításához pozitív vagy negatív. */
export const FEELINGS: Array<[string, Valence]> = [
  ['nyugodt', 'positive'],
  ['vidám', 'positive'],
  ['motivált', 'positive'],
  ['fókuszált', 'positive'],
  ['hálás', 'positive'],
  ['fáradt', 'negative'],
  ['ideges', 'negative'],
  ['szorongó', 'negative'],
  ['frusztrált', 'negative'],
  ['szomorú', 'negative'],
  ['túlterhelt', 'negative'],
  ['unott', 'negative'],
];

const VALENCE = new Map(FEELINGS);
export const feelingValence = (name: string): Valence | null => VALENCE.get(name.trim().toLocaleLowerCase('hu')) ?? null;

/**
 * Egy nap érzéseinek összesítése.
 * balance: az érzések előjeles erősségének átlaga (pozitív +, negatív −), −5 … +5;
 * negative: a negatív érzések száma. Érzés nélküli napon null.
 */
export function feelingDayStats(feelings: FeelingLog[] | undefined): { balance: number | null; negative: number } | null {
  if (!feelings?.length) return null;
  const signed = feelings.map((f) => ({ v: feelingValence(f.name), i: f.intensity })).filter((x) => x.v !== null);
  const balance = signed.length ? Math.round((signed.reduce((s, x) => s + (x.v === 'positive' ? x.i : -x.i), 0) / signed.length) * 100) / 100 : null;
  return { balance, negative: signed.filter((x) => x.v === 'negative').length };
}
