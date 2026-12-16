import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDB } from '../../src/db/db';
import { createTag, setHealthField, setJournalText, setRating, setSleepTimes, toggleTag } from '../../src/db/journal';
import { baseFields } from '../../src/db/repo';
import type { HealthDaily, JournalEntry } from '../../src/db/types';
import { autoExplain, autoValue, autoValues, bedMinutes, sleepRecords } from '../../src/features/habits/auto';
import { HEALTH_FIELDS, parseHealthInput } from '../../src/features/health/fields';
import { addDays } from '../../src/lib/day';
import { freshDb, habit } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

describe('napló', () => {
  it('skála: beállítás, felülírás, újabb koppintásra törlés; egy bejegyzés naponta', async () => {
    await setRating('2026-12-16', 'evening', 'm1', 4);
    await setRating('2026-12-16', 'evening', 'm2', 2);
    await setRating('2026-12-16', 'evening', 'm1', 5);
    let e = (await db.journalEntries.toArray())[0];
    expect(e.ratings).toEqual({ m1: 5, m2: 2 });
    await setRating('2026-12-16', 'evening', 'm2', 2);
    e = (await db.journalEntries.toArray())[0];
    expect(e.ratings).toEqual({ m1: 5 });
    await toggleTag('2026-12-16', 't1');
    await setJournalText('2026-12-16', 'evening', 'Jó nap volt.');
    expect(await db.journalEntries.count()).toBe(1);
    e = (await db.journalEntries.toArray())[0];
    expect(e).toMatchObject({ tagIds: ['t1'], text: 'Jó nap volt.' });
    await toggleTag('2026-12-16', 't1');
    expect((await db.journalEntries.toArray())[0].tagIds).toEqual([]);
  });

  it('reggeli bejegyzés külön, időpontokkal', async () => {
    await setRating('2026-12-16', 'morning', 'sq', 3);
    await setSleepTimes('2026-12-16', { bedTime: '23:40', wakeTime: '06:50' });
    const rows = await db.journalEntries.orderBy('date').toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'morning', bedTime: '23:40', wakeTime: '06:50', ratings: { sq: 3 } });
  });

  it('címke: azonos nevű nem jön létre kétszer', async () => {
    const a = await createTag('Edzőterem', 'Testi');
    const b = await createTag(' edzőterem ', 'Testi');
    expect(b.id).toBe(a.id);
    expect(await db.tags.count()).toBe(1);
  });
});

describe('egészségadatok', () => {
  it('mezőnkénti kézi bevitel, forrás jelölése, törlés', async () => {
    await setHealthField('2026-12-16', 'restingHr', 52);
    await setHealthField('2026-12-16', 'sleepMinutes', 450);
    let row = (await db.healthDaily.toArray())[0];
    expect(row).toMatchObject({ restingHr: 52, sleepMinutes: 450, sources: { restingHr: 'manual', sleepMinutes: 'manual' } });
    await setHealthField('2026-12-16', 'restingHr', null);
    row = (await db.healthDaily.toArray())[0];
    expect(row.restingHr).toBeNull();
    expect(row.sources).toEqual({ sleepMinutes: 'manual' });
  });

  it('bevitel ellenőrzése: h:mm, HH:mm, tartományok', () => {
    const f = (k: string) => HEALTH_FIELDS.find((x) => x.key === k)!;
    expect(parseHealthInput(f('sleepMinutes'), '7:30')).toEqual({ ok: true, value: 450 });
    expect(parseHealthInput(f('sleepMinutes'), '7,5')).toEqual({ ok: true, value: 450 });
    expect(parseHealthInput(f('sleepMinutes'), '7:75').ok).toBe(false);
    expect(parseHealthInput(f('bedTime'), '23.15')).toEqual({ ok: true, value: '23:15' });
    expect(parseHealthInput(f('restingHr'), '25').ok).toBe(false);
    expect(parseHealthInput(f('restingHr'), '55')).toEqual({ ok: true, value: 55 });
    expect(parseHealthInput(f('steps'), '12 500')).toEqual({ ok: true, value: 12500 });
    expect(parseHealthInput(f('hrv'), '')).toEqual({ ok: true, value: null });
  });
});

describe('automatikusan számolt szokások', () => {
  const morning = (date: string, bedTime: string | null, wakeTime: string | null): JournalEntry => ({
    ...baseFields(),
    date,
    kind: 'morning',
    ratings: {},
    tagIds: [],
    text: '',
    bedTime,
    wakeTime,
  });
  const health = (date: string, patch: Partial<HealthDaily>): HealthDaily => ({
    ...baseFields(),
    date,
    sleepMinutes: null,
    sleepScore: null,
    bedTime: null,
    wakeTime: null,
    restingHr: null,
    hrv: null,
    avgStress: null,
    bodyBatteryMax: null,
    steps: null,
    sources: {},
    ...patch,
  });

  it('lefekvési idő éjfél körül is összevethető', () => {
    expect(bedMinutes('23:30')! < bedMinutes('00:30')!).toBe(true);
  });

  it('a Garmin-adat elsőbbséget élvez, hiányzó mezőnél a check-in számít', () => {
    const r = sleepRecords([health('2026-12-16', { bedTime: '23:10', sleepMinutes: 440 })], [morning('2026-12-16', '22:00', '06:40')]);
    expect(r.get('2026-12-16')).toEqual({ bedTime: '23:10', wakeTime: '06:40', sleepMinutes: 440 });
    const r2 = sleepRecords([], [morning('2026-12-16', '23:30', '06:30')]);
    expect(r2.get('2026-12-16')?.sleepMinutes).toBe(420);
  });

  it('ébredés időben: ±30 perc a 14 napos mediántól, kevés adatnál hiányzik', () => {
    const rows: JournalEntry[] = [];
    for (let i = 1; i <= 10; i++) rows.push(morning(addDays('2026-12-16', -i), null, '06:30'));
    rows.push(morning('2026-12-16', null, '06:55'));
    const records = sleepRecords([], rows);
    const h = habit({ auto: 'wakeOnTime' });
    expect(autoValue(h, records, '2026-12-16')).toBe(1);
    records.get('2026-12-16')!.wakeTime = '07:10';
    expect(autoValue(h, records, '2026-12-16')).toBe(0);
    expect(autoValue(h, records, addDays('2026-12-16', -9))).toBeUndefined(); // csak 1 korábbi adat
  });

  it('lefekvés időben: a D napra a másnapi rekord elalvási ideje számít, éjfél átlépésével', () => {
    const rows: JournalEntry[] = [];
    for (let i = 0; i < 10; i++) rows.push(morning(addDays('2026-12-16', -i), i % 2 ? '23:50' : '00:10', null));
    rows.push(morning('2026-12-17', '00:30', null));
    const records = sleepRecords([], rows);
    const h = habit({ auto: 'bedtimeOnTime' });
    expect(autoValue(h, records, '2026-12-16')).toBe(1); // 00:30 vs medián ~00:00
    records.get('2026-12-17')!.bedTime = '01:15';
    expect(autoValue(h, records, '2026-12-16')).toBe(0);
    expect(autoExplain(h, records, '2026-12-16')).toMatch(/01:15/);
  });

  it('alvás legalább X óra', () => {
    const records = sleepRecords([health('2026-12-16', { sleepMinutes: 400 }), health('2026-12-15', { sleepMinutes: 470 })], []);
    const h = habit({ auto: 'sleepAtLeast', target: 420 });
    expect(Object.fromEntries(autoValues(h, records))).toEqual({ '2026-12-16': 0, '2026-12-15': 1 });
  });
});
