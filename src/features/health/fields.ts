// Az egészség- (Garmin-) mezők leírása, bevitele és ellenőrzése.
import type { HealthDaily } from '../../db/types';
import { formatHHmm, parseHHmm } from '../../lib/day';

export type HealthField = 'sleepMinutes' | 'sleepScore' | 'bedTime' | 'wakeTime' | 'restingHr' | 'hrv' | 'avgStress' | 'bodyBatteryMax' | 'steps';

export interface HealthFieldDef {
  key: HealthField;
  label: string;
  unit: string;
  kind: 'duration' | 'time' | 'int';
  min?: number;
  max?: number;
  placeholder: string;
}

export const HEALTH_FIELDS: HealthFieldDef[] = [
  { key: 'sleepMinutes', label: 'Alvás időtartama', unit: 'ó:pp', kind: 'duration', min: 0, max: 16 * 60, placeholder: '7:30' },
  { key: 'sleepScore', label: 'Alvási pontszám', unit: '0–100', kind: 'int', min: 0, max: 100, placeholder: '80' },
  { key: 'bedTime', label: 'Elalvás', unit: 'ó:pp', kind: 'time', placeholder: '23:15' },
  { key: 'wakeTime', label: 'Ébredés', unit: 'ó:pp', kind: 'time', placeholder: '6:45' },
  { key: 'restingHr', label: 'Nyugalmi pulzus', unit: 'bpm', kind: 'int', min: 30, max: 120, placeholder: '55' },
  { key: 'hrv', label: 'Éjszakai HRV', unit: 'ms', kind: 'int', min: 5, max: 250, placeholder: '45' },
  { key: 'avgStress', label: 'Átlagos stressz', unit: '0–100', kind: 'int', min: 0, max: 100, placeholder: '30' },
  { key: 'bodyBatteryMax', label: 'Body Battery max.', unit: '0–100', kind: 'int', min: 0, max: 100, placeholder: '85' },
  { key: 'steps', label: 'Lépések', unit: 'db', kind: 'int', min: 0, max: 150_000, placeholder: '8000' },
];

export const ALL_HEALTH_FIELDS = HEALTH_FIELDS.map((f) => f.key);

export type ParsedField = { ok: true; value: number | string | null } | { ok: false; error: string };

/** Egy mező szöveges bevitelének ellenőrzése. Üres bemenet = törlés (null). */
export function parseHealthInput(def: HealthFieldDef, text: string): ParsedField {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  if (def.kind === 'time') {
    const m = parseHHmm(t.replace('.', ':'));
    return m === null ? { ok: false, error: 'ÓÓ:PP formátum kell (pl. 23:15).' } : { ok: true, value: formatHHmm(m) };
  }
  if (def.kind === 'duration') {
    const hm = /^(\d{1,2})[:.](\d{2})$/.exec(t);
    let minutes: number | null = null;
    if (hm && Number(hm[2]) < 60) minutes = Number(hm[1]) * 60 + Number(hm[2]);
    else if (/^\d{1,2}([,]\d+)?$/.test(t)) minutes = Math.round(Number(t.replace(',', '.')) * 60); // „7,5” óra
    if (minutes === null) return { ok: false, error: 'Óra:perc formátum kell (pl. 7:30).' };
    if (minutes > def.max!) return { ok: false, error: 'Legfeljebb 16 óra adható meg.' };
    return { ok: true, value: minutes };
  }
  if (!/^\d+$/.test(t.replace(/\s/g, ''))) return { ok: false, error: 'Egész számot adj meg.' };
  const n = Number(t.replace(/\s/g, ''));
  if (n < def.min! || n > def.max!) return { ok: false, error: `${def.min}–${def.max} közötti érték lehet.` };
  return { ok: true, value: n };
}

export function formatHealthValue(def: HealthFieldDef, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (def.kind === 'duration') {
    const m = value as number;
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  }
  if (def.kind === 'int') return new Intl.NumberFormat('hu-HU').format(value as number);
  return String(value);
}

export function healthValue(row: HealthDaily | undefined, key: HealthField): number | string | null {
  return (row?.[key] as number | string | null | undefined) ?? null;
}
