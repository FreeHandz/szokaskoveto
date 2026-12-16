import { TABLE_LABELS, DATA_TABLES } from '../../../db/types';
import type { BackupPreview } from '../../../backup/validate';
import { formatDayFull, formatTimestamp } from '../../../lib/format';

/** Egy mentés előnézete: időpont, rekordszámok, dátumtartomány. */
export function BackupPreviewView({ preview }: { preview: BackupPreview }) {
  return (
    <div className="preview">
      <dl className="kv">
        <dt>Készült</dt>
        <dd>{formatTimestamp(preview.exportedAt)}</dd>
        <dt>Időszak</dt>
        <dd>
          {preview.dateRange ? `${formatDayFull(preview.dateRange.from)} – ${formatDayFull(preview.dateRange.to)}` : 'nincs dátumos adat'}
        </dd>
        <dt>Összesen</dt>
        <dd>{preview.total} rekord</dd>
      </dl>
      <table className="counts">
        <tbody>
          {DATA_TABLES.filter((t) => preview.counts[t] > 0).map((t) => (
            <tr key={t}>
              <td>{TABLE_LABELS[t]}</td>
              <td className="num">{preview.counts[t]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
