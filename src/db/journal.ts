// Napló (esti és reggeli bejegyzés), skálák, címkék és egészségadatok adatelérése.
// Minden érintés azonnal ment; nincs külön „Mentés” gomb.
import type { HealthField } from '../features/health/fields';
import { getDb } from './db';
import { baseFields, nowIso } from './repo';
import type { HealthDaily, HealthSource, JournalEntry, JournalKind, JournalMetric, Tag, MealKind, MealLog, MealRating, DayEvent, FeelingLog } from './types';

function findEntry(date: string, kind: JournalKind) {
  return getDb().journalEntries.where('[date+kind]').equals([date, kind]).first();
}

/** Bejegyzés módosítása (ha nincs, létrehozza; ha kukában van, feléleszti). */
async function upsertJournal(date: string, kind: JournalKind, change: (cur: JournalEntry) => Partial<JournalEntry>): Promise<JournalEntry> {
  const db = getDb();
  return db.transaction('rw', db.journalEntries, async () => {
    const existing = await findEntry(date, kind);
    const empty: JournalEntry = { ...baseFields(), date, kind, ratings: {}, tagIds: [], text: '', bedTime: null, wakeTime: null };
    const cur: JournalEntry = existing ? (existing.deletedAt ? { ...empty, id: existing.id, createdAt: existing.createdAt } : existing) : empty;
    const next: JournalEntry = { ...cur, ...change(cur), deletedAt: null, updatedAt: nowIso() };
    await db.journalEntries.put(next);
    return next;
  });
}

/** Skálaérték; a már kiválasztott érték újbóli koppintása törli. */
export function setRating(date: string, kind: JournalKind, metricId: string, value: number | null) {
  return upsertJournal(date, kind, (cur) => {
    const ratings = { ...cur.ratings };
    if (value === null || ratings[metricId] === value) delete ratings[metricId];
    else ratings[metricId] = value;
    return { ratings };
  });
}

export function toggleTag(date: string, tagId: string) {
  return upsertJournal(date, 'evening', (cur) => ({
    tagIds: cur.tagIds.includes(tagId) ? cur.tagIds.filter((t) => t !== tagId) : [...cur.tagIds, tagId],
  }));
}

export function setJournalText(date: string, kind: JournalKind, text: string) {
  return upsertJournal(date, kind, () => ({ text }));
}

export function setSleepTimes(date: string, patch: { bedTime?: string | null; wakeTime?: string | null }) {
  return upsertJournal(date, 'morning', () => patch);
}

// ---- Skálák és címkék ----

export async function createMetric(input: Pick<JournalMetric, 'name' | 'kind' | 'lowLabel' | 'highLabel' | 'invert'>): Promise<JournalMetric> {
  const db = getDb();
  return db.transaction('rw', db.journalMetrics, async () => {
    const all = await db.journalMetrics.toArray();
    const order = Math.max(-1, ...all.map((m) => m.order)) + 1;
    const m: JournalMetric = { ...baseFields(), ...input, min: 1, max: 5, order, archivedAt: null };
    await db.journalMetrics.add(m);
    return m;
  });
}

export async function updateMetric(id: string, patch: Partial<Pick<JournalMetric, 'name' | 'lowLabel' | 'highLabel' | 'invert' | 'archivedAt' | 'order'>>) {
  await getDb().journalMetrics.update(id, { ...patch, updatedAt: nowIso() });
}

export async function createTag(name: string, group: string): Promise<Tag> {
  const db = getDb();
  const existing = (await db.tags.toArray()).find((t) => !t.deletedAt && t.name.toLowerCase() === name.trim().toLowerCase());
  if (existing) {
    if (existing.archivedAt) await updateTag(existing.id, { archivedAt: null });
    return existing;
  }
  const t: Tag = { ...baseFields(), name: name.trim(), group: group.trim() || 'Egyéb', archivedAt: null };
  await db.tags.add(t);
  return t;
}

export async function updateTag(id: string, patch: Partial<Pick<Tag, 'name' | 'group' | 'archivedAt'>>) {
  await getDb().tags.update(id, { ...patch, updatedAt: nowIso() });
}

// ---- Egészségadatok ----

/** Egy mező kézi beállítása (null = törlés). A forrás mezőnként „manual” lesz. */
export async function setHealthField(date: string, field: HealthField, value: number | string | null, source: HealthSource = 'manual') {
  const db = getDb();
  await db.transaction('rw', db.healthDaily, async () => {
    const existing = await db.healthDaily.where('date').equals(date).first();
    const empty: HealthDaily = {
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
    };
    const cur = existing ? (existing.deletedAt ? { ...empty, id: existing.id } : existing) : empty;
    const sources = { ...cur.sources };
    if (value === null) delete sources[field];
    else sources[field] = source;
    await db.healthDaily.put({ ...cur, [field]: value, sources, deletedAt: null, updatedAt: nowIso() });
  });
}

// ---- Napközbeni energiamérés (a napi, azaz esti bejegyzésen tárolva) ----

export function addEnergyCheck(date: string, value: number, time: string) {
  return upsertJournal(date, 'evening', (cur) => ({
    energyChecks: [...(cur.energyChecks ?? []), { time, value }].sort((a, b) => a.time.localeCompare(b.time)),
  }));
}

export function removeEnergyCheck(date: string, time: string) {
  return upsertJournal(date, 'evening', (cur) => ({ energyChecks: (cur.energyChecks ?? []).filter((c) => c.time !== time) }));
}

// ---- Étkezések (a napi, azaz esti bejegyzésen tárolva) ----
export { MEAL_LABELS, MEAL_RATING_LABELS, MEAL_TAGS } from './meals';

const sortMeals = (meals: MealLog[]) =>
  [...meals].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.kind.localeCompare(b.kind));

/**
 * Étkezés értékelése. A főétkezésből naponta egy van (újraértékelésnél az időpont marad);
 * nasiból több is lehet: id nélkül új jön létre. Visszaadja az étkezés azonosítóját.
 */
export async function rateMeal(date: string, kind: MealKind, rating: MealRating, time: string | null, id?: string): Promise<string> {
  let resultId = id ?? crypto.randomUUID();
  await upsertJournal(date, 'evening', (cur) => {
    const meals = [...(cur.meals ?? [])];
    const idx = id ? meals.findIndex((m) => m.id === id) : kind === 'snack' ? -1 : meals.findIndex((m) => m.kind === kind);
    if (idx >= 0) {
      resultId = meals[idx].id;
      meals[idx] = { ...meals[idx], rating, time: meals[idx].time ?? (rating === 'skipped' ? null : time) };
    } else meals.push({ id: resultId, kind, rating, time: rating === 'skipped' ? null : time, tags: [] });
    return { meals: sortMeals(meals) };
  });
  return resultId;
}

export function updateMeal(date: string, id: string, patch: Partial<Pick<MealLog, 'time' | 'tags'>>) {
  return upsertJournal(date, 'evening', (cur) => ({ meals: sortMeals((cur.meals ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m))) }));
}

export function removeMeal(date: string, id: string) {
  return upsertJournal(date, 'evening', (cur) => ({ meals: (cur.meals ?? []).filter((m) => m.id !== id) }));
}

// ---- Események (a napi, azaz esti bejegyzésen tárolva) ----
const sortEvents = (events: DayEvent[]) => [...events].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));

export async function addEvent(date: string, name: string, time: string | null, note?: string, intensity?: number | null): Promise<string> {
  const id = crypto.randomUUID();
  const clean = name.trim().replace(/\s+/g, ' ');
  await upsertJournal(date, 'evening', (cur) => ({
    events: sortEvents([
      ...(cur.events ?? []),
      { id, name: clean, time, ...(note?.trim() ? { note: note.trim() } : {}), ...(intensity ? { intensity } : {}) },
    ]),
  }));
  return id;
}

export function updateEvent(date: string, id: string, patch: Partial<Pick<DayEvent, 'name' | 'time' | 'note' | 'intensity'>>) {
  return upsertJournal(date, 'evening', (cur) => ({ events: sortEvents((cur.events ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e))) }));
}

export function removeEvent(date: string, id: string) {
  return upsertJournal(date, 'evening', (cur) => ({ events: (cur.events ?? []).filter((e) => e.id !== id) }));
}

// ---- Napközbeni érzések (a napi, azaz esti bejegyzésen tárolva) ----
const sortFeelings = (f: FeelingLog[]) => [...f].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));

export async function addFeeling(date: string, name: string, intensity: number, time: string | null, note?: string): Promise<string> {
  const id = crypto.randomUUID();
  await upsertJournal(date, 'evening', (cur) => ({
    feelings: sortFeelings([...(cur.feelings ?? []), { id, name: name.trim(), intensity, time, ...(note?.trim() ? { note: note.trim() } : {}) }]),
  }));
  return id;
}

export function removeFeeling(date: string, id: string) {
  return upsertJournal(date, 'evening', (cur) => ({ feelings: (cur.feelings ?? []).filter((f) => f.id !== id) }));
}
