import { useLiveQuery } from 'dexie-react-hooks';
import { PageHeader } from '../../app/PageHeader';
import { listTrash, restoreFromTrash, TRASH_RETENTION_DAYS } from '../../db/repo';
import { TABLE_LABELS } from '../../db/types';
import { formatTimestamp } from '../../lib/format';
import { useToast } from '../../ui/Toast';

export function TrashPage() {
  const items = useLiveQuery(() => listTrash(), [], []);
  const toast = useToast();
  const now = Date.now();
  return (
    <div className="page">
      <PageHeader title="Kuka" back="/beallitasok" />
      <p className="muted">
        A törölt elemek {TRASH_RETENTION_DAYS} napig visszaállíthatók. Utána a böngészőből eltűnnek, de a napi mentésekben megmaradnak.
      </p>
      {items.length === 0 ? (
        <div className="card empty">A kuka üres.</div>
      ) : (
        <ul className="list card">
          {items.map((it) => {
            const daysLeft = Math.max(0, TRASH_RETENTION_DAYS - Math.floor((now - Date.parse(it.deletedAt)) / 86_400_000));
            return (
              <li key={`${it.table}:${it.key}`} className="list-row">
                <span>
                  <strong>{it.label}</strong>{' '}
                  <span className="badge">{TABLE_LABELS[it.table]}</span>
                  <span className="muted small">
                    {' '}
                    törölve: {formatTimestamp(it.deletedAt)} · még {daysLeft} napig
                  </span>
                </span>
                <button
                  className="btn btn-small"
                  onClick={async () => {
                    await restoreFromTrash(it.table, it.key);
                    toast.show(`Visszaállítva: ${it.label}`);
                  }}
                >
                  Visszaállítás
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
