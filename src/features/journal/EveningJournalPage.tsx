import { useNavigate } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { setJournalText } from '../../db/journal';
import { formatDayLong } from '../../lib/format';
import { useDebouncedText } from '../../ui/useDebouncedText';
import { HabitSummaryBar } from './HabitSummaryBar';
import { ScaleRow } from './ScaleRow';
import { TagChips } from './TagChips';
import { ratedCount, useJournalDay } from './useJournal';

/**
 * Esti napló: egyetlen képernyő, telefonon görgetés nélkül. Minden érintés azonnal ment,
 * a „Kész” gomb csak bezárja a nézetet. Részben kitöltve is érvényes.
 */
export function EveningJournalPage() {
  const { selectedDate, isToday } = useDate();
  const navigate = useNavigate();
  const day = useJournalDay(selectedDate, 'evening');
  const text = useDebouncedText(day?.entry?.text ?? '', (t) => setJournalText(selectedDate, 'evening', t));

  if (!day) return null;
  const rated = ratedCount(day.metrics, day.entry);

  const close = () => {
    text.onBlur();
    navigate('/');
  };

  return (
    <div className="journal">
      <div className="journal-head">
        <h1>Esti napló</h1>
        <span className="muted small">
          {isToday ? 'ma' : formatDayLong(selectedDate)} · {rated}/{day.metrics.length} skála
        </span>
      </div>
      <HabitSummaryBar date={selectedDate} />
      <div className="scales">
        {day.metrics.map((m) => (
          <ScaleRow key={m.id} metric={m} date={selectedDate} kind="evening" value={day.entry?.ratings[m.id]} />
        ))}
      </div>
      <TagChips tags={day.tags} selected={day.entry?.tagIds ?? []} date={selectedDate} />
      <div className="journal-foot">
      <label className="journal-text">
        <span className="sr-only">Mi történt ma?</span>
        <textarea
          rows={1}
          placeholder={isToday ? 'Mi történt ma?' : 'Mi történt aznap?'}
          value={text.value}
          maxLength={2000}
          onChange={(e) => text.onChange(e.target.value)}
          onBlur={text.onBlur}
        />
      </label>
      <button className="btn btn-primary journal-done" onClick={close}>
        Kész
      </button>
      </div>
    </div>
  );
}
