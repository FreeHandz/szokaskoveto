import { beforeEach, describe, expect, it } from 'vitest';
import { buildDailyTable, mealDayStats, type RawData } from '../../src/analysis/buildDailyTable';
import type { AppDB } from '../../src/db/db';
import { rateMeal, removeMeal, updateMeal } from '../../src/db/journal';
import type { JournalEntry, MealLog } from '../../src/db/types';
import { freshDb } from './helpers';

const meal = (kind: MealLog['kind'], rating: MealLog['rating'], time: string | null, tags: string[] = []): MealLog => ({ id: `${kind}-${time}`, kind, rating, time, tags });

describe('étkezések mentése', () => {
  let db: AppDB;
  beforeEach(async () => {
    db = await freshDb();
  });
  const meals = async () => (await db.journalEntries.where('[date+kind]').equals(['2026-12-16', 'evening']).first())?.meals ?? [];

  it('főétkezésből egy van (újraértékelésnél az időpont marad), nasiból több; címke, törlés', async () => {
    await rateMeal('2026-12-16', 'lunch', 'ok', '12:30');
    await rateMeal('2026-12-16', 'lunch', 'good', '13:10');
    const s1 = await rateMeal('2026-12-16', 'snack', 'poor', '15:00');
    await rateMeal('2026-12-16', 'snack', 'good', '10:00');
    await rateMeal('2026-12-16', 'breakfast', 'skipped', '09:00');
    let m = await meals();
    expect(m.map((x) => [x.kind, x.rating, x.time])).toEqual([
      ['snack', 'good', '10:00'],
      ['lunch', 'good', '12:30'],
      ['snack', 'poor', '15:00'],
      ['breakfast', 'skipped', null],
    ]);
    await updateMeal('2026-12-16', s1, { tags: ['sweet'] });
    await removeMeal('2026-12-16', m.find((x) => x.kind === 'breakfast')!.id);
    m = await meals();
    expect(m).toHaveLength(3);
    expect(m.find((x) => x.id === s1)!.tags).toEqual(['sweet']);
  });
});

describe('étkezésekből számolt változók', () => {
  it('első/utolsó étkezés, ablak, késői evés (hajnali étkezés az előző naphoz), értékelés', () => {
    const s = mealDayStats([meal('breakfast', 'good', '07:30'), meal('dinner', 'poor', '21:30'), meal('lunch', 'skipped', null)], '04:00')!;
    expect(s).toMatchObject({ first: 7.5, last: 21.5, window: 14, late: true, quality: 1 });
    const night = mealDayStats([meal('lunch', 'ok', '12:00'), meal('snack', 'poor', '01:00')], '04:00')!;
    expect(night).toMatchObject({ last: 25, window: 13, late: true });
    expect(mealDayStats([], '04:00')).toBeNull();
  });

  it('a napi táblában: időzítés, kimaradt főétkezés, címkék 0/1 változóként', () => {
    const j = (date: string, meals: MealLog[]): JournalEntry =>
      ({ id: date, date, kind: 'evening', ratings: {}, tagIds: [], text: '', bedTime: null, wakeTime: null, meals, createdAt: '', updatedAt: '', deletedAt: null }) as JournalEntry;
    const raw: RawData = {
      habits: [],
      habitEntries: [],
      journalEntries: [
        j('2026-12-01', [meal('breakfast', 'good', '08:00'), meal('snack', 'poor', '16:00', ['sweet'])]),
        j('2026-12-02', [meal('breakfast', 'skipped', null), meal('dinner', 'ok', '19:00', ['c:Laktózos'])]),
      ],
      journalMetrics: [],
      tags: [],
      healthDaily: [],
      todos: [],
      dayBoundary: '04:00',
      today: '2026-12-03',
      dayOffs: {},
    };
    const t = buildDailyTable(raw);
    expect(t.values['computed:firstMeal']).toEqual([8, 19, null]);
    expect(t.values['computed:eatingWindow']).toEqual([8, null, null]);
    expect(t.values['computed:lateEating']).toEqual([0, 0, null]);
    expect(t.values['computed:mealSkipped']).toEqual([0, 1, null]);
    expect(t.values['mealTag:sweet']).toEqual([1, 0, null]);
    expect(t.values['mealTag:veg']).toBeUndefined();
    expect(t.values['mealTag:c:Laktózos']).toEqual([0, 1, null]);
    expect(t.variables.find((v) => v.id === 'mealTag:c:Laktózos')?.label).toBe('Étkezés: laktózos');
  });
});
