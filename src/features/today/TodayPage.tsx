import { useDate } from '../../app/DateContext';
import { formatDayLong } from '../../lib/format';
import { DayStatus } from './DayStatus';
import { MealBar } from './MealBar';
import { QuickLog } from './QuickLog';
import { TodayHabits } from '../habits/TodayHabits';
import { TodayTodos } from '../todos/TodayTodos';
import { EveningPrompt, MorningPrompt, PastMorningPrompt } from '../journal/JournalPrompts';

export function TodayPage() {
  const { selectedDate, isToday } = useDate();
  return (
    <div className="page">
      <div className="page-header">
        <h1>{isToday ? 'Ma' : formatDayLong(selectedDate)}</h1>
        {!isToday && <span className="badge">pótlás</span>}
      </div>
      <DayStatus />
      <QuickLog />
      <MealBar />
      <MorningPrompt />
      <PastMorningPrompt />
      <EveningPrompt />
      <TodayHabits />
      <TodayTodos />
    </div>
  );
}
