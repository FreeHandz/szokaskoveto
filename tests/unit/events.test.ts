import { beforeEach, describe, expect, it } from 'vitest';
import { buildDailyTable, type RawData } from '../../src/analysis/buildDailyTable';
import type { AppDB } from '../../src/db/db';
import { eventNames, suggestEvents } from '../../src/db/events';
import { addEvent, removeEvent } from '../../src/db/journal';
import type { DayEvent, JournalEntry } from '../../src/db/types';
import { freshDb } from './helpers';

const j = (date: string, names: string[], text = ''): JournalEntry =>
  ({
    id: date,
    date,
    kind: 'evening',
    ratings: {},
    tagIds: [],
    text,
    bedTime: null,
    wakeTime: null,
    events: names.map((name, i): DayEvent => ({ id: `${date}-${i}`, name, time: null })),
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  }) as JournalEntry;

describe('események mentése', () => {
  let db: AppDB;
  beforeEach(async () => {
    db = await freshDb();
  });

  it('felvétel időrendben, megjegyzéssel, törlés', async () => {
    await addEvent('2026-12-16', '  Koncert  ', '20:00', 'Müpa');
    const mozi = await addEvent('2026-12-16', 'Mozi', '17:30');
    let ev = (await db.journalEntries.where('[date+kind]').equals(['2026-12-16', 'evening']).first())!.events!;
    expect(ev.map((e) => [e.name, e.time, e.note])).toEqual([
      ['Mozi', '17:30', undefined],
      ['Koncert', '20:00', 'Müpa'],
    ]);
    await removeEvent('2026-12-16', mozi);
    ev = (await db.journalEntries.where('[date+kind]').equals(['2026-12-16', 'evening']).first())!.events!;
    expect(ev.map((e) => e.name)).toEqual(['Koncert']);
  });
});

describe('események nevei és javaslatok', () => {
  const entries = [j('2026-12-01', ['koncert', 'Mozi']), j('2026-12-05', ['Koncert']), j('2026-12-07', ['Kocsmázás', 'Vendégség a szomszédnál'])];

  it('csoportosít kis- és nagybetűtől függetlenül, a legutóbbi írásmóddal, gyakoriság szerint', () => {
    const n = eventNames(entries);
    expect(n[0]).toMatchObject({ key: 'koncert', name: 'Koncert', count: 2, lastDate: '2026-12-05' });
    expect(n).toHaveLength(4);
  });

  it('a szó elején egyezők előre kerülnek, a bárhol egyezők utána', () => {
    const n = eventNames(entries);
    expect(suggestEvents(n, 'ko').map((x) => x.name)).toEqual(['Koncert', 'Kocsmázás']);
    expect(suggestEvents(n, 'szom').map((x) => x.name)).toEqual(['Vendégség a szomszédnál']);
    expect(suggestEvents(n, 'oz').map((x) => x.name)).toEqual(['Mozi']);
  });
});

describe('események az elemzésben', () => {
  it('eseményenként 0/1 változó (adat nélküli napon hiányzik), plusz „volt valamilyen esemény”', () => {
    const raw: RawData = {
      habits: [],
      habitEntries: [],
      journalEntries: [j('2026-12-01', ['Koncert']), j('2026-12-02', [], 'csendes nap'), j('2026-12-04', ['koncert', 'Mozi'])],
      journalMetrics: [],
      tags: [],
      healthDaily: [],
      todos: [],
      dayBoundary: '04:00',
      today: '2026-12-04',
      dayOffs: {},
    };
    const t = buildDailyTable(raw);
    expect(t.values['event:koncert']).toEqual([1, 0, null, 1]);
    expect(t.values['event:mozi']).toEqual([0, 0, null, 1]);
    expect(t.variables.find((v) => v.id === 'event:koncert')).toMatchObject({ label: 'koncert', group: 'event', kind: 'binary' });
    expect(t.values['computed:eventAny']).toEqual([1, 0, null, 1]);
  });
});
