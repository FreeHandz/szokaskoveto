// Fejlesztői mintaadat beírása és eltávolítása. A sample: true rekordok soha nem kerülnek mentésbe.
import { generateSample } from '../analysis/sampleData';
import { getDb } from './db';
import { DATA_TABLES } from './types';

export async function insertSample(today: string, days = 90): Promise<number> {
  const db = getDb();
  const [metrics, tags] = await Promise.all([db.journalMetrics.toArray(), db.tags.toArray()]);
  const s = generateSample(days, today, metrics, tags, Date.now() % 100000);
  let added = 0;
  await db.transaction('rw', [db.habits, db.habitEntries, db.journalEntries, db.healthDaily, db.todos], async () => {
    await db.habits.bulkPut(s.habits);
    // Ütközésnél (ugyanarra a napra már van valódi adat) a mintaadat kimarad.
    const takenJournal = new Set((await db.journalEntries.toArray()).map((e) => `${e.date}|${e.kind}`));
    const takenHealth = new Set((await db.healthDaily.toArray()).map((h) => h.date));
    const takenEntries = new Set((await db.habitEntries.toArray()).map((e) => `${e.habitId}|${e.date}`));
    const j = s.journalEntries.filter((e) => !takenJournal.has(`${e.date}|${e.kind}`));
    const h = s.healthDaily.filter((x) => !takenHealth.has(x.date));
    const he = s.habitEntries.filter((e) => !takenEntries.has(`${e.habitId}|${e.date}`));
    await db.journalEntries.bulkAdd(j);
    await db.healthDaily.bulkAdd(h);
    await db.habitEntries.bulkAdd(he);
    await db.todos.bulkAdd(s.todos);
    added = s.habits.length + j.length + h.length + he.length + s.todos.length;
  });
  return added;
}

export async function removeSample(): Promise<number> {
  const db = getDb();
  let removed = 0;
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) {
      const keys = (await db.table(t).toArray()).filter((r: { sample?: boolean }) => r.sample === true).map((r) => db.table(t).schema.primKey.keyPath === 'key' ? r.key : r.id);
      await db.table(t).bulkDelete(keys);
      removed += keys.length;
    }
  });
  return removed;
}

export async function countSample(): Promise<number> {
  const db = getDb();
  let n = 0;
  for (const t of DATA_TABLES) n += (await db.table(t).toArray()).filter((r: { sample?: boolean }) => r.sample === true).length;
  return n;
}
