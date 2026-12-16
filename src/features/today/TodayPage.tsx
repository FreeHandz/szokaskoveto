import { useDate } from '../../app/DateContext';
import { formatDayLong } from '../../lib/format';
import { TodayHabits } from '../habits/TodayHabits';
import { EveningPrompt, MorningPrompt, PastMorningPrompt } from '../journal/JournalPrompts';

export function TodayPage() {
  const { selectedDate, isToday } = useDate();
  return (
    <div className="page">
      <div className="page-header">
        <h1>{isToday ? 'Ma' : formatDayLong(selectedDate)}</h1>
        {!isToday && <span className="badge">pótlás</span>}
      </div>
      <MorningPrompt />
      <PastMorningPrompt />
      <EveningPrompt />
      <TodayHabits />
    </div>
  );
}
