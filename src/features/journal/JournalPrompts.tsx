import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import { DEFAULT_DAY_BOUNDARY, parseHHmm, wallClock } from '../../lib/day';
import { useNow, useSetting } from '../../ui/hooks';
import { MorningCard } from './MorningCard';
import { activeMetrics, ratedCount } from './useJournal';

export const DEFAULT_EVENING_TIME = '20:00';
export const DEFAULT_MORNING_TIME = '08:00';

function useCompletion(date: string) {
  return useLiveQuery(async () => {
    const db = getDb();
    const [ev, mo] = await Promise.all([
      db.journalEntries.where('[date+kind]').equals([date, 'evening']).first(),
      db.journalEntries.where('[date+kind]').equals([date, 'morning']).first(),
    ]);
    const evMetrics = await activeMetrics('evening');
    const moMetrics = await activeMetrics('morning');
    return {
      evening: { rated: ratedCount(evMetrics, ev?.deletedAt ? undefined : ev), total: evMetrics.length },
      morning: { rated: ratedCount(moMetrics, mo?.deletedAt ? undefined : mo), total: moMetrics.length },
    };
  }, [date]);
}

/** A reggeli check-in kártya (a nap határától délig) a Ma képernyő tetején. */
export function MorningPrompt() {
  const { selectedDate, isToday } = useDate();
  const boundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const now = useNow();
  const c = useCompletion(selectedDate);
  const [hidden, setHidden] = useState<string | null>(null);
  if (!c || !isToday || hidden === selectedDate) return null;
  const minutes = wallClock(now).minutes;
  const inWindow = minutes >= (parseHHmm(boundary) ?? 240) && minutes < 12 * 60;
  if (!inWindow) return null;
  return <MorningCard date={selectedDate} onCollapse={() => setHidden(selectedDate)} />;
}

/** Esti napló kártya (a beállított időponttól, amíg nincs kitöltve), pótláskor mindig. */
export function EveningPrompt() {
  const { selectedDate, isToday } = useDate();
  const eveningTime = useSetting('eveningReminder', DEFAULT_EVENING_TIME);
  const dayBoundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const now = useNow();
  const c = useCompletion(selectedDate);
  if (!c) return null;
  const minutes = wallClock(now).minutes;
  const boundary = parseHHmm(dayBoundary) ?? 240;
  const afterTime = minutes >= (parseHHmm(eveningTime) ?? 1200) || minutes < boundary;
  const complete = c.evening.total > 0 && c.evening.rated === c.evening.total;
  if (isToday && (!afterTime || complete)) return null;
  return (
    <Link to="/naplo/esti" className={`card prompt ${complete ? 'prompt-done' : ''}`}>
      <span>
        <strong>Esti napló</strong>
        <span className="muted small">
          {complete ? 'Kitöltve' : c.evening.rated ? `${c.evening.rated}/${c.evening.total} skála kitöltve – folytatás` : 'Kb. egy perc. Hogy telt a nap?'}
        </span>
      </span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

/** Pótláskor (korábbi napon) a reggeli bejegyzés is elérhető egy összecsukott kártyából. */
export function PastMorningPrompt() {
  const { selectedDate, isToday } = useDate();
  const c = useCompletion(selectedDate);
  const [open, setOpen] = useState(false);
  if (!c || isToday) return null;
  if (open) return <MorningCard date={selectedDate} onCollapse={() => setOpen(false)} />;
  return (
    <button className="card prompt" onClick={() => setOpen(true)}>
      <span>
        <strong>Reggeli check-in</strong>
        <span className="muted small">
          {c.morning.rated === c.morning.total && c.morning.total > 0 ? 'Kitöltve' : `${c.morning.rated}/${c.morning.total} skála`}
        </span>
      </span>
      <span aria-hidden="true">▸</span>
    </button>
  );
}
