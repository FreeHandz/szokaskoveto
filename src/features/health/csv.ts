// Általános CSV-importáló az egészségadatokhoz (Garmin Connect jelentések és bármilyen táblázat).
// Tiszta függvények: elemzés, oszlop-felismerés, dátum/szám/idő formátumok, előnézet ütközésekkel.
import type { HealthDaily } from '../../db/types';
import { formatHHmm } from '../../lib/day';
import { HEALTH_FIELDS, type HealthField } from './fields';

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

/** CSV elemzése: elválasztó felismerése (; , tab), idézőjelek, BOM, CRLF. */
export function parseCsv(text: string): ParsedCsv {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const counts = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length] as const);
  const delimiter = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x !== '')) rows.push(row);
  const [headers = [], ...data] = rows;
  return { headers, rows: data, delimiter };
}

export type Target = HealthField | 'date' | 'ignore';
export type Mapping = Target[];

/** Oszlopnév → mező: magyar és angol Garmin-megnevezések, kisbetűsen, ékezet nélkül keresve. */
const PATTERNS: Array<[Target, RegExp]> = [
  ['date', /^(date|datum|nap|day|calendar date|naptari datum)$|datum|date/],
  ['sleepScore', /sleep score|alvasi pontszam|alvas pontszam|pontszam/],
  ['sleepMinutes', /sleep (duration|time)|total sleep|alvas (idotartama|ideje|hossza)|^alvas$|duration|idotartam/],
  ['bedTime', /bed ?time|sleep start|elalvas|lefekves|start/],
  ['wakeTime', /wake|ebredes|sleep end|end/],
  ['restingHr', /resting (heart rate|hr)|nyugalmi (pulzus|szivritmus)|rhr/],
  ['hrv', /hrv/],
  ['avgStress', /stress|stressz/],
  ['bodyBatteryMax', /body battery/],
  ['steps', /steps|lepes/],
];

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[_\-()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function guessMapping(headers: string[]): Mapping {
  const used = new Set<Target>();
  return headers.map((h) => {
    const n = normalize(h);
    for (const [target, re] of PATTERNS) {
      if (!used.has(target) && re.test(n)) {
        used.add(target);
        return target;
      }
    }
    return 'ignore';
  });
}

/** A fejléc azonosítója az előbeállításokhoz. */
export function headerKey(headers: string[]): string {
  return headers.map(normalize).join('|');
}

// ---- Dátum ----

const HU_MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'szep', 'okt', 'nov', 'dec'];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthIndex(word: string): number {
  const w = normalize(word).replace(/\./g, '');
  for (const list of [HU_MONTHS, EN_MONTHS]) {
    const i = list.findIndex((m) => w.startsWith(m));
    if (i >= 0) return i + 1;
  }
  return -1;
}

const pad = (n: number) => String(n).padStart(2, '0');
function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export type DateOrder = 'dmy' | 'mdy';

/** A számokkal írt, nem ÉÉÉÉ-kezdetű dátumoknál (pl. 03/04/2026) a sorrend az oszlop értékeiből derül ki. */
export function detectDateOrder(values: string[]): DateOrder {
  for (const v of values) {
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(v.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) return 'dmy';
    if (Number(m[2]) > 12) return 'mdy';
  }
  return 'dmy';
}

export function parseDate(text: string, order: DateOrder = 'dmy', fallbackYear?: number): string | null {
  const t = text.trim();
  let m = /^(\d{4})[.\-/ ]\s?(\d{1,2})[.\-/ ]\s?(\d{1,2})\.?/.exec(t); // 2026-12-16, 2026. 12. 16.
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{4})\.?\s*([a-zA-Záéíóöőúüű]+)\.?\s*(\d{1,2})\.?/.exec(t); // 2026. dec. 16.
  if (m && monthIndex(m[2]) > 0) return iso(+m[1], monthIndex(m[2]), +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(t); // 16.12.2026, 12/16/2026
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return order === 'dmy' ? iso(y, +m[2], +m[1]) : iso(y, +m[1], +m[2]);
  }
  m = /^([a-zA-Z]+)\.?\s+(\d{1,2}),?\s*(\d{4})?/.exec(t); // Dec 16, 2026 / Dec 16
  if (m && monthIndex(m[1]) > 0) return iso(m[3] ? +m[3] : (fallbackYear ?? new Date().getFullYear()), monthIndex(m[1]), +m[2]);
  m = /^(\d{1,2})\.?\s+([a-zA-Záéíóöőúüű]+)\.?,?\s*(\d{4})?/.exec(t); // 16 Dec 2026
  if (m && monthIndex(m[2]) > 0) return iso(m[3] ? +m[3] : (fallbackYear ?? new Date().getFullYear()), monthIndex(m[2]), +m[1]);
  return null;
}

// ---- Számok, időtartam, időpont ----

/** Szám tizedesvesszővel vagy -ponttal, ezres elválasztóval (szóköz, pont, vessző), mértékegységgel. */
export function parseNumber(text: string): number | null {
  let t = text.trim().replace(/[\s ]/g, '').replace(/[^\d.,-]/g, '');
  if (!t || t === '-' || t === '--') return null;
  const hasComma = t.includes(',');
  const hasDot = t.includes('.');
  if (hasComma && hasDot) {
    // Az utolsó elválasztó a tizedesjel.
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (hasComma) {
    t = /,\d{3}$/.test(t) && !/^-?0,/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if (hasDot && /^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Időtartam percben: „7:32”, „7h 32m”, „7 ó 32 p”, „7,5” (óra, ha < 24), „452” (perc). */
export function parseDuration(text: string): number | null {
  const t = normalize(text);
  if (!t || t === '--') return null;
  let m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (m) return +m[1] * 60 + +m[2] + Math.round((m[3] ? +m[3] : 0) / 60);
  m = /^(?:(\d+)\s*(?:h|o|ora|hr|hrs)\.?)?\s*(?:(\d+)\s*(?:m|p|perc|min|mins)\.?)?$/.exec(t);
  if (m && (m[1] || m[2])) return (m[1] ? +m[1] * 60 : 0) + (m[2] ? +m[2] : 0);
  const n = parseNumber(text);
  if (n === null) return null;
  return n < 24 ? Math.round(n * 60) : Math.round(n);
}

/** Időpont „HH:mm”-re: „23:15”, „23.15”, „11:15 PM”, „2026-12-16 23:15”. */
export function parseTime(text: string): string | null {
  const t = text.trim();
  const m = /(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?/i.exec(t);
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  if (m[3]) {
    const pm = /^p/i.test(m[3]);
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 23 || min > 59) return null;
  return formatHHmm(h * 60 + min);
}

export function parseCell(field: HealthField, text: string): number | string | null | 'invalid' {
  if (!text.trim() || /^-+$/.test(text.trim())) return null;
  const def = HEALTH_FIELDS.find((f) => f.key === field)!;
  let v: number | string | null;
  if (def.kind === 'time') v = parseTime(text);
  else if (def.kind === 'duration') v = parseDuration(text);
  else {
    const n = parseNumber(text);
    v = n === null ? null : Math.round(n);
  }
  if (v === null) return 'invalid';
  if (typeof v === 'number' && ((def.min !== undefined && v < def.min) || (def.max !== undefined && v > def.max))) return 'invalid';
  return v;
}

// ---- Előnézet ----

export interface PreviewCell {
  field: HealthField;
  value: number | string;
  /** A meglévő érték, ha eltér. */
  existing?: number | string | null;
  /** A meglévő érték kézi (alapból nem írjuk felül). */
  manualConflict: boolean;
}

export interface PreviewRow {
  date: string;
  cells: PreviewCell[];
  invalid: Array<{ field: HealthField; text: string }>;
}

export interface Preview {
  rows: PreviewRow[];
  /** Sorok, ahol a dátum nem értelmezhető. */
  badDates: Array<{ line: number; text: string }>;
  conflicts: number;
}

export function buildPreview(csv: ParsedCsv, mapping: Mapping, existing: HealthDaily[], today: string): Preview {
  const dateCol = mapping.indexOf('date');
  const rows = new Map<string, PreviewRow>();
  const badDates: Preview['badDates'] = [];
  if (dateCol < 0) return { rows: [], badDates, conflicts: 0 };
  const order = detectDateOrder(csv.rows.map((r) => r[dateCol] ?? ''));
  const fallbackYear = Number(today.slice(0, 4));
  const byDate = new Map(existing.filter((h) => !h.deletedAt).map((h) => [h.date, h]));
  csv.rows.forEach((r, i) => {
    const date = parseDate(r[dateCol] ?? '', order, fallbackYear);
    if (!date || date > today) {
      badDates.push({ line: i + 2, text: r[dateCol] ?? '' });
      return;
    }
    const row: PreviewRow = rows.get(date) ?? { date, cells: [], invalid: [] };
    mapping.forEach((target, col) => {
      if (target === 'date' || target === 'ignore') return;
      const text = r[col] ?? '';
      const v = parseCell(target, text);
      if (v === null) return;
      if (v === 'invalid') {
        row.invalid.push({ field: target, text });
        return;
      }
      const cur = byDate.get(date);
      const old = cur ? (cur[target] as number | string | null) : null;
      const cell: PreviewCell = { field: target, value: v, manualConflict: false };
      if (old !== null && old !== undefined && old !== v) {
        cell.existing = old;
        cell.manualConflict = (cur!.sources?.[target] ?? 'manual') === 'manual';
      }
      if (old === v) return; // nincs változás
      row.cells = row.cells.filter((c) => c.field !== target).concat(cell);
    });
    rows.set(date, row);
  });
  const list = [...rows.values()].filter((r) => r.cells.length || r.invalid.length).sort((a, b) => b.date.localeCompare(a.date));
  return { rows: list, badDates, conflicts: list.reduce((n, r) => n + r.cells.filter((c) => c.manualConflict).length, 0) };
}

export const cellKey = (date: string, field: string) => `${date}|${field}`;
