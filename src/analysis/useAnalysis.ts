import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useDate } from '../app/DateContext';
import { getDb } from '../db/db';
import { DEFAULT_DAY_BOUNDARY } from '../lib/day';
import { DEFAULT_SYMPTOMS, SYMPTOMS_SETTING } from '../db/symptoms';
import { useSetting } from '../ui/hooks';
import { analyze, DEFAULT_THRESHOLDS, type AnalysisOutput, type Thresholds } from './analyze';
import { buildDailyTable, type DailyTable, type RawData } from './buildDailyTable';
import type { WorkerRequest, WorkerResponse } from './worker';

export interface AnalysisState {
  table: DailyTable;
  output: AnalysisOutput;
  ms: number;
}

let worker: Worker | null = null;
let seq = 0;
/** Gyorsítótár: csak adatváltozáskor (vagy más beállításnál) számol újra. */
const cache = new Map<string, AnalysisState>();

function getWorker(): Worker | null {
  if (worker || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  return worker;
}

function run(req: Omit<WorkerRequest, 'id'>): Promise<AnalysisState> {
  const w = getWorker();
  if (!w) {
    const t0 = performance.now();
    const table = buildDailyTable(req.raw);
    return Promise.resolve({ table, output: analyze(table, req.options), ms: performance.now() - t0 });
  }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<WorkerResponse>) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', onMsg);
      if (e.data.error || !e.data.table || !e.data.output) reject(new Error(e.data.error ?? 'Ismeretlen hiba'));
      else resolve({ table: e.data.table, output: e.data.output, ms: e.data.ms });
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ ...req, id } satisfies WorkerRequest);
  });
}

/** Az összes nyers adat, plusz egy aláírás, amely bármely rekord változásakor változik. */
function useRawData(): { raw: RawData; signature: string } | undefined {
  const { today } = useDate();
  const dayBoundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const dayOffs = useSetting<Record<string, string>>('dayOffs', {});
  const dayScoreMetrics = useSetting<string[]>('dayScoreMetrics', []);
  const symptoms = useSetting<string[]>(SYMPTOMS_SETTING, DEFAULT_SYMPTOMS);
  return useLiveQuery(async () => {
    const db = getDb();
    const [habits, habitEntries, journalEntries, journalMetrics, tags, healthDaily, todos] = await Promise.all([
      db.habits.toArray(),
      db.habitEntries.toArray(),
      db.journalEntries.toArray(),
      db.journalMetrics.toArray(),
      db.tags.toArray(),
      db.healthDaily.toArray(),
      db.todos.toArray(),
    ]);
    const all = [habits, habitEntries, journalEntries, journalMetrics, tags, healthDaily, todos];
    let latest = '';
    for (const t of all) for (const r of t) if (r.updatedAt > latest) latest = r.updatedAt;
    const signature = `${all.map((t) => t.length).join(',')}|${latest}|${today}|${dayBoundary}|${JSON.stringify(dayOffs)}|${dayScoreMetrics.join(',')}|${symptoms.join(',')}`;
    return { raw: { habits, habitEntries, journalEntries, journalMetrics, tags, healthDaily, todos, dayBoundary, today, dayOffs, dayScoreMetrics, symptoms }, signature };
  }, [today, dayBoundary, JSON.stringify(dayOffs), dayScoreMetrics.join(","), symptoms.join(",")]);
}

export function useAnalysis(periodDays: number | null): { state: AnalysisState | null; loading: boolean; error: string | null } {
  const data = useRawData();
  const thresholds = useSetting<Thresholds>('analysisThresholds', DEFAULT_THRESHOLDS);
  const [state, setState] = useState<AnalysisState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = data ? `${data.signature}|${periodDays}|${JSON.stringify(thresholds)}` : null;

  useEffect(() => {
    if (!data || !key) return;
    const hit = cache.get(key);
    if (hit) {
      setState(hit);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    run({ raw: data.raw, options: { periodDays, thresholds: { ...DEFAULT_THRESHOLDS, ...thresholds } } })
      .then((s) => {
        if (cache.size > 8) cache.clear();
        cache.set(key, s);
        if (alive) {
          setState(s);
          setError(null);
        }
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { state, loading, error };
}
