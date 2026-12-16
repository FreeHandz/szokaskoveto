import { setRating } from '../../db/journal';
import type { JournalKind, JournalMetric } from '../../db/types';

/** Egy skála: öt nagy gomb, a két végén rövid felirat. Nincs előre kiválasztott érték. */
export function ScaleRow({ metric, date, kind, value }: { metric: JournalMetric; date: string; kind: JournalKind; value: number | undefined }) {
  const values = Array.from({ length: metric.max - metric.min + 1 }, (_, i) => metric.min + i);
  return (
    <div className="scale" role="radiogroup" aria-label={`${metric.name} (${metric.min}: ${metric.lowLabel}, ${metric.max}: ${metric.highLabel})`}>
      <div className="scale-head">
        <span className="scale-name">{metric.name}</span>
        <span className="scale-ends" aria-hidden="true">
          {metric.lowLabel} – {metric.highLabel}
        </span>
      </div>
      <div className="scale-buttons">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            aria-label={`${metric.name}: ${v}${v === metric.min ? ` (${metric.lowLabel})` : v === metric.max ? ` (${metric.highLabel})` : ''}`}
            className={`scale-btn ${value === v ? 'on' : ''} ${metric.invert ? 'inverted' : ''}`}
            onClick={() => setRating(date, kind, metric.id, v)}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}
