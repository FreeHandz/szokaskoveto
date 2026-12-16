// Napok kezelése: minden nap YYYY-MM-DD szöveg Europe/Budapest szerint,
// a nap pedig a beállított határidőpontban (alapból 04:00) ér véget.

export const TIME_ZONE = 'Europe/Budapest';
export const DEFAULT_DAY_BOUNDARY = '04:00';

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface WallClock {
  date: string; // YYYY-MM-DD
  minutes: number; // éjfél óta eltelt perc
}

/** Budapesti falióra-idő egy adott pillanatban. */
export function wallClock(now: Date): WallClock {
  const parts = Object.fromEntries(partsFormatter.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** "HH:mm" → perc; hibás bemenetre null. */
export function parseHHmm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function formatHHmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** A logikai nap: a határidőpont előtt még az előző naphoz tartozik. */
export function logicalDate(now: Date, boundary: string = DEFAULT_DAY_BOUNDARY): string {
  const { date, minutes } = wallClock(now);
  const boundaryMinutes = parseHHmm(boundary) ?? 240;
  return minutes < boundaryMinutes ? addDays(date, -1) : date;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateString(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Naptári napok hozzáadása YYYY-MM-DD szöveghez (időzónától független). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** b − a napokban. */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** A hét napja hétfő = 0 … vasárnap = 6. */
export function weekdayIndex(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (d + 6) % 7;
}

/** A dátumot tartalmazó hét hétfője. */
export function startOfWeek(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

/** Dátum Date objektumként helyi délben (date-fns formázáshoz, DST-biztos). */
export function toLocalNoon(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

/**
 * Óra:perc mező gépelés közbeni formázása számbillentyűzethez: a számjegyek közé magától kerül
 * a kettőspont („730” → „7:30”, „2315” → „23:15”). Más elválasztóval („7,5”) a szöveg változatlan marad.
 */
export function maskClock(text: string): string {
  if (!/^[\d:]*$/.test(text)) return text;
  const digits = text.replace(/\D/g, '').slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, -2)}:${digits.slice(-2)}`;
}

/** Óra:perc szöveg értelmezése bevitelkor: „23” → 23:00, „23.15” → 23:15. */
export function parseClockInput(text: string): number | null {
  const t = text.trim().replace(/[.,]/, ':');
  return parseHHmm(/^\d{1,2}$/.test(t) ? `${t}:00` : t);
}
