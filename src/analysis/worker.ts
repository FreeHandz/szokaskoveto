// Az elemzés Web Workerben fut, hogy a felület ne akadjon.
import { analyze, type AnalysisOptions, type AnalysisOutput } from './analyze';
import { buildDailyTable, type DailyTable, type RawData } from './buildDailyTable';

export interface WorkerRequest {
  id: number;
  raw: RawData;
  options: AnalysisOptions;
}

export interface WorkerResponse {
  id: number;
  table?: DailyTable;
  output?: AnalysisOutput;
  error?: string;
  ms: number;
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const t0 = performance.now();
  try {
    const table = buildDailyTable(e.data.raw);
    const output = analyze(table, e.data.options);
    (self as unknown as Worker).postMessage({ id: e.data.id, table, output, ms: performance.now() - t0 } satisfies WorkerResponse);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: e.data.id, error: (err as Error).message, ms: performance.now() - t0 } satisfies WorkerResponse);
  }
};
