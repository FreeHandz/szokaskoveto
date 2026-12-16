import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { PageHeader } from '../../app/PageHeader';
import { getDb } from '../../db/db';
import { addDays, isDateString } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { HealthFieldsForm } from './HealthFieldsForm';

/** Egy nap egészségadatainak kézi bevitele (visszamenőleg is). */
export function HealthDayPage() {
  const { date = '' } = useParams();
  const { today } = useDate();
  const navigate = useNavigate();
  const row = useLiveQuery(async () => (await getDb().healthDaily.where('date').equals(date).first()) ?? null, [date]);
  if (!isDateString(date) || date > today) return <Navigate to="/naplo?nezet=egeszseg" replace />;
  if (row === undefined) return null;
  return (
    <div className="page">
      <PageHeader title="Egészségadatok" back="/naplo?nezet=egeszseg" />
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="icon-btn" onClick={() => navigate(`/naplo/egeszseg/${addDays(date, -1)}`, { replace: true })} aria-label="Előző nap">
          ◀
        </button>
        <strong>{formatDayLong(date)}</strong>
        <button className="icon-btn" disabled={date >= today} onClick={() => navigate(`/naplo/egeszseg/${addDays(date, 1)}`, { replace: true })} aria-label="Következő nap">
          ▶
        </button>
      </div>
      <section className="card">
        <p className="muted small">Mezőnként a mező elhagyásakor ment. Üresre törölve az érték törlődik. Az alvás az erre a napra virradó éjszakáról szól.</p>
        <HealthFieldsForm date={date} row={row ?? undefined} />
      </section>
    </div>
  );
}
