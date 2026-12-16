// Események segédfüggvényei (függőség nélkül, az elemző háttérszál is használja).
import type { DayEvent, JournalEntry } from './types';

/** Csoportosítási kulcs: kis- és nagybetűtől, felesleges szóközöktől független. */
export function eventKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
}

export interface EventName {
  key: string;
  /** A legutóbb használt írásmód. */
  name: string;
  count: number;
  lastDate: string;
}

/** A korábbi események nevei gyakoriság, majd frissesség szerint. */
export function eventNames(entries: Pick<JournalEntry, 'date' | 'events' | 'deletedAt'>[]): EventName[] {
  const byKey = new Map<string, EventName>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    for (const ev of e.events ?? []) {
      const key = eventKey(ev.name);
      if (!key) continue;
      const cur = byKey.get(key);
      if (!cur) byKey.set(key, { key, name: ev.name, count: 1, lastDate: e.date });
      else {
        cur.count++;
        if (e.date >= cur.lastDate) {
          cur.lastDate = e.date;
          cur.name = ev.name;
        }
      }
    }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate));
}

/** Javaslatok a beírt szövegre: előbb a szó elején egyezők, aztán a bárhol egyezők. */
export function suggestEvents(names: EventName[], text: string, limit = 6): EventName[] {
  const q = eventKey(text);
  if (!q) return names.slice(0, limit);
  const starts = names.filter((n) => n.key.startsWith(q) || n.key.split(' ').some((w) => w.startsWith(q)));
  const rest = names.filter((n) => !starts.includes(n) && n.key.includes(q));
  return [...starts, ...rest].slice(0, limit);
}

export type { DayEvent };
