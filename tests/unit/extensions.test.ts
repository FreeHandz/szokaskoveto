import { beforeEach, describe, expect, it } from 'vitest';
import { buildDailyTable, dayScoreOf, type RawData } from '../../src/analysis/buildDailyTable';
import { keywordStats, tokenize } from '../../src/analysis/keywords';
import { monthPeriod, previousPeriod } from '../../src/analysis/review';
import type { AppDB } from '../../src/db/db';
import { createHabit, defaultHabitInput, setEntryValue, setSkipReason, stopTimer, startTimer } from '../../src/db/habits';
import { addTodo, setTodoDone } from '../../src/db/todos';
import type { JournalMetric } from '../../src/db/types';
import { computeStreaks, completionRate, isDayDone, isIdealReached, milestones, newMilestone } from '../../src/features/habits/logic';
import { timeSlots } from '../../src/features/habits/HabitPatterns';
import { arrangeToday, nextDue } from '../../src/features/todos/logic';
import { addDays } from '../../src/lib/day';
import { entry, freshDb, habit, todo } from './helpers';

let db: AppDB;
beforeEach(async () => {
  db = await freshDb();
});

describe('minimum és ideális cél', () => {
  const h = habit({ type: 'duration', target: 3600, minTarget: 600 });
  it('a minimum is siker, az ideális külön jelzés', () => {
    expect(isDayDone(h, 300)).toBe(false);
    expect(isDayDone(h, 600)).toBe(true);
    expect(isIdealReached(h, 600)).toBe(false);
    expect(isIdealReached(h, 3600)).toBe(true);
  });
});

describe('szabadnapok a sorozatban és az arányban', () => {
  it('a szabadnap nem szakítja meg a sorozatot, és nem rontja az arányt', () => {
    const h = habit();
    const v = new Map([
      ['2026-12-10', 1],
      ['2026-12-11', 1],
      ['2026-12-13', 1],
    ]);
    expect(computeStreaks(h, v, '2026-12-13', '2026-12-10').current).toBe(1);
    expect(computeStreaks(h, v, '2026-12-13', '2026-12-10', new Set(['2026-12-12'])).current).toBe(3);
    expect(completionRate(h, v, '2026-12-13', '2026-12-10', 4, new Set(['2026-12-12']))).toMatchObject({ done: 3, total: 3 });
  });
});

describe('mérföldkövek', () => {
  it('napok és órák, az épp elért mérföldkő', () => {
    const h = habit({ type: 'duration' });
    const v = new Map(Array.from({ length: 30 }, (_, i) => [addDays('2026-11-01', i), 1200] as [string, number]));
    const m = milestones(h, v);
    expect(m.days).toBe(30);
    expect(m.hours).toBe(10);
    expect(m.reached).toEqual(['7 nap', '30 nap', '10 óra']);
    const before = new Map(v);
    before.delete('2026-11-30');
    expect(newMilestone(h, before, v)).toBe('10 óra');
  });
});

describe('bejelölés időpontja, kihagyás oka', () => {
  it('ma bejelölve rögzül az idő, 0-ra állítva törlődik; a kihagyás oka 0-val jár', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Edzés' });
    const today = new Date();
    const d = today.getHours() < 4 ? addDays(today.toISOString().slice(0, 10), -1) : `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await setEntryValue(h.id, d, 1);
    let e = await db.habitEntries.where('[habitId+date]').equals([h.id, d]).first();
    expect(e?.time).toMatch(/^\d{2}:\d{2}$/);
    await setSkipReason(h.id, d, 'Fáradt voltam');
    e = await db.habitEntries.where('[habitId+date]').equals([h.id, d]).first();
    expect(e).toMatchObject({ value: 0, time: null, skipReason: 'Fáradt voltam' });
    // Pótlásnál (régi nap) nincs időpont.
    await setEntryValue(h.id, '2026-01-05', 1);
    expect((await db.habitEntries.where('[habitId+date]').equals([h.id, '2026-01-05']).first())?.time).toBeNull();
  });

  it('stopper: az időpont az indítás ideje', async () => {
    const h = await createHabit({ ...defaultHabitInput(), name: 'Gyakorlás', type: 'duration' });
    const start = new Date();
    start.setMinutes(start.getMinutes() - 30);
    const day = (() => {
      const t = new Date();
      return t.getHours() < 4 ? null : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    })();
    if (!day || start.getDate() !== new Date().getDate()) return; // éjfél körül nem értelmezhető
    await startTimer(h.id, day, start);
    const t = await db.timers.toArray();
    await stopTimer(t[0].id);
    const e = await db.habitEntries.where('[habitId+date]').equals([h.id, day]).first();
    expect(e?.time).toBe(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`);
  });

  it('időpont-sávok', () => {
    expect(timeSlots(['06:30', '23:10', '01:00', '19:00']).filter(([, n]) => n)).toEqual([
      ['Reggel (4–10)', 1],
      ['Este (18–22)', 1],
      ['Késő este (22–4)', 2],
    ]);
  });
});

describe('elemzés: késő esti változó, napi pontszám, szabadnapok', () => {
  const metric = (id: string, extra: Partial<JournalMetric> = {}): JournalMetric =>
    ({ id, name: id, kind: 'evening', min: 1, max: 5, lowLabel: '', highLabel: '', invert: false, order: 0, archivedAt: null, createdAt: '', updatedAt: '', deletedAt: null, ...extra }) as JournalMetric;

  it('napi pontszám normálva, fordított skálával', () => {
    expect(dayScoreOf([metric('a'), metric('b', { invert: true })], (m) => (m.id === 'a' ? 5 : 1))).toBe(100);
    expect(dayScoreOf([metric('a'), metric('b'), metric('c')], (m) => (m.id === 'a' ? 3 : undefined))).toBeNull();
  });

  it('habitLate és a szabadnap kiesése', () => {
    const h = habit({ id: 'h1', createdAt: '2026-12-01T08:00:00.000Z' });
    const entries = Array.from({ length: 6 }, (_, i) => entry('h1', addDays('2026-12-01', i), 1, { time: i % 2 ? '21:00' : '07:30' }));
    const raw: RawData = {
      habits: [h],
      habitEntries: entries,
      journalEntries: [],
      journalMetrics: [],
      tags: [],
      healthDaily: [],
      todos: [],
      dayBoundary: '04:00',
      today: '2026-12-06',
      dayOffs: { '2026-12-02': 'sick' },
    };
    const t = buildDailyTable(raw);
    expect(t.values['habitLate:h1']).toEqual([0, null, 0, 1, 0, 1]);
    expect(t.values['habit:h1'][1]).toBeNull();
  });
});

describe('kulcsszavak', () => {
  it('tokenizálás és jó/rossz napi szavak', () => {
    expect(tokenize('Edzés után, edzés! Nagyon jó volt a koncert.')).toEqual(['edzés', 'koncert']);
    const texts = new Map<string, string>();
    const scores = new Map<string, number>();
    for (let i = 0; i < 12; i++) {
      const d = addDays('2026-11-01', i);
      const good = i % 2 === 0;
      texts.set(d, good ? 'séta erdő barátok' : 'határidő fejfájás meló');
      scores.set(d, good ? 80 + i : 20 + i);
    }
    const r = keywordStats(texts, scores);
    expect(r.goodWords.map((w) => w.word)).toContain('séta');
    expect(r.badWords.map((w) => w.word)).toContain('fejfájás');
    expect(r.goodWords.map((w) => w.word)).not.toContain('fejfájás');
  });
});

describe('visszatekintés időszakai', () => {
  it('hónap és előző hónap', () => {
    expect(monthPeriod('2026-02')).toMatchObject({ from: '2026-02-01', to: '2026-02-28', label: '2026. február' });
    expect(previousPeriod(monthPeriod('2026-01'), 'month').from).toBe('2025-12-01');
  });
});

describe('teendők: ismétlődés, fő feladatok, energia', () => {
  it('következő határidő mindig a jövőben, hónap végén levágva', () => {
    expect(nextDue('2026-12-10', '2026-12-16', 'weekly')).toBe('2026-12-17');
    expect(nextDue(null, '2026-12-16', 'weekly')).toBe('2026-12-23');
    expect(nextDue('2026-01-31', '2026-01-31', 'monthly')).toBe('2026-02-28');
  });

  it('kész jelöléskor egyszer jön létre a következő példány; a visszavonás eltávolítja', async () => {
    const t = await addTodo('Heti nagytakarítás');
    await db.todos.update(t.id, { repeat: 'weekly', dueDate: '2026-12-16' });
    const undo = await setTodoDone(t.id, true, '2026-12-16');
    let all = (await db.todos.toArray()).filter((x) => !x.deletedAt);
    expect(all).toHaveLength(2);
    expect(all.find((x) => x.id !== t.id)).toMatchObject({ status: 'open', dueDate: '2026-12-23', bucket: 'later', repeat: 'weekly' });
    await setTodoDone(t.id, false);
    await setTodoDone(t.id, true, '2026-12-16');
    expect((await db.todos.toArray()).filter((x) => !x.deletedAt)).toHaveLength(2);
    await undo();
    all = (await db.todos.toArray()).filter((x) => !x.deletedAt);
    expect(all).toHaveLength(1);
  });

  it('fő feladatok elöl (max. 3), alacsony energiánál a könnyűek előre', () => {
    const list = [
      todo('a', { energy: 'hard' }),
      todo('b', { priority: 'high' }),
      todo('c', { energy: 'easy' }),
      todo('d'),
    ];
    const r = arrangeToday(list, true);
    expect(r.focus.map((t) => t.title)).toEqual(['b']);
    expect(r.rest.map((t) => t.title)).toEqual(['c', 'd', 'a']);
    expect(arrangeToday(list, false).rest.map((t) => t.title)).toEqual(['a', 'c', 'd']);
  });
});

describe('semleges szokás', () => {
  it('nincs cél, nincs színezés; az előfordulás napja számít a gyakoriságba', async () => {
    const { goalReached, weekStats } = await import('../../src/features/habits/logic');
    const h = habit({ polarity: 'neutral' });
    const v = new Map([['2026-12-15', 1]]);
    expect(goalReached(h, 1, weekStats(h, v, '2026-12-15'))).toBe(false);
    expect(isDayDone(h, 1)).toBe(true);
    expect(isDayDone(h, 0)).toBe(false);
    expect(completionRate(h, v, '2026-12-16', '2026-12-14', 3)).toMatchObject({ done: 1, total: 2 });
  });
});
