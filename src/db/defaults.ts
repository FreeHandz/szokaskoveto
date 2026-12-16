// Alapértelmezett naplóskálák és címkék az első indításkor.
import { getDb } from './db';
import { baseFields } from './repo';
import type { JournalMetric, Tag } from './types';

type MetricSeed = Pick<JournalMetric, 'name' | 'kind' | 'lowLabel' | 'highLabel' | 'invert'>;

const METRICS: MetricSeed[] = [
  { name: 'Hangulat', kind: 'evening', lowLabel: 'nagyon rossz', highLabel: 'nagyon jó', invert: false },
  { name: 'Energia', kind: 'evening', lowLabel: 'kimerült', highLabel: 'tele energiával', invert: false },
  { name: 'Fizikai állapot', kind: 'evening', lowLabel: 'nagyon rossz', highLabel: 'kiváló', invert: false },
  { name: 'Stressz', kind: 'evening', lowLabel: 'nyugodt', highLabel: 'nagyon feszült', invert: true },
  { name: 'Fókusz', kind: 'evening', lowLabel: 'szétszórt', highLabel: 'nagyon fókuszált', invert: false },
  { name: 'Elégedettség a nappal', kind: 'evening', lowLabel: 'elégedetlen', highLabel: 'nagyon elégedett', invert: false },
  { name: 'Alvás minősége', kind: 'morning', lowLabel: 'nagyon rossz', highLabel: 'kiváló', invert: false },
  { name: 'Energia ébredéskor', kind: 'morning', lowLabel: 'kimerült', highLabel: 'kipihent', invert: false },
];

const TAGS: Array<Pick<Tag, 'name' | 'group'>> = [
  { name: 'Fejfájás', group: 'Testi' },
  { name: 'Betegség', group: 'Testi' },
  { name: 'Veszekedés', group: 'Társas' },
  { name: 'Társasági program', group: 'Társas' },
  { name: 'Utazás', group: 'Környezet' },
  { name: 'Fellépés/stúdió', group: 'Munka' },
  { name: 'Rossz idő', group: 'Környezet' },
  { name: 'Késő képernyőhasználat', group: 'Testi' },
  { name: 'Nagy munkanap', group: 'Munka' },
];

/**
 * Csak akkor tölt fel, ha még nincs egyetlen skála és címke sem. Rögzített azonosítókkal, hogy a több
 * eszközön létrehozott alapértelmezések szinkronkor egybeessenek, ne duplikálódjanak.
 */
export async function seedDefaults(): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.journalMetrics, db.tags, async () => {
    if ((await db.journalMetrics.count()) === 0) {
      await db.journalMetrics.bulkAdd(
        METRICS.map((m, i) => ({ ...baseFields(), id: `default-metric-${i + 1}`, ...m, min: 1, max: 5, order: i, archivedAt: null })),
      );
    }
    if ((await db.tags.count()) === 0) {
      await db.tags.bulkAdd(TAGS.map((t, i) => ({ ...baseFields(), id: `default-tag-${i + 1}`, ...t, archivedAt: null })));
    }
  });
}
