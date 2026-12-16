import { adjustEntry, setEntryValue, startTimer, stopTimer, type Undo } from '../../db/habits';
import type { Habit, HabitEntry, Timer } from '../../db/types';
import { daysBetween } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { useLongPress } from '../../ui/useLongPress';
import { useToast } from '../../ui/Toast';
import { autoExplain, type SleepRecord } from './auto';
import {
  didIt,
  formatAmount,
  formatProgress,
  formatStopwatch,
  formatValue,
  goalReached,
  isIdealReached,
  minutesOf,
  progressRatio,
  type WeekStats,
} from './logic';

interface Props {
  habit: Habit;
  date: string;
  isToday: boolean;
  entry: HabitEntry | undefined;
  week: WeekStats;
  timer: Timer | undefined;
  /** Kerülendőnél az utolsó előfordulás (a kiválasztott napig). */
  lastOccurrence: string | undefined;
  startDate: string;
  now: number;
  onEdit: (focus: EditFocus) => void;
  /** Gyengébb nap: a „Miért csinálom?” mondat megjelenik. */
  showWhy?: boolean;
  /** Hívódik, amikor a szokás most teljesült (láncolás, mérföldkő). */
  onCompleted?: (habit: Habit) => void;
}

export type EditFocus = 'value' | 'note' | 'triggers';

export function HabitCard({ habit, date, isToday, entry, week, timer, lastOccurrence, startDate, now, onEdit, showWhy, onCompleted }: Props) {
  const toast = useToast();
  const value = entry?.value ?? 0;
  const running = timer ? Math.max(0, (now - Date.parse(timer.startedAt)) / 1000) : 0;
  const shownValue = value + (timer && timer.date === date ? running : 0);
  const reached = goalReached(habit, shownValue, { ...week, sum: week.sum + (shownValue - value) });
  const longPress = useLongPress(() => onEdit('note'));
  const avoid = habit.polarity === 'avoid';
  const neutral = habit.polarity === 'neutral';
  const happened = avoid && didIt(value);

  const act = async (fn: () => Promise<Undo>, message: string, nextValue?: number) => {
    const undo = await fn();
    toast.show(message, { undo });
    if (nextValue !== undefined && !avoid && !goalReached(habit, value, week) && goalReached(habit, nextValue, { ...week, sum: week.sum + nextValue - value })) {
      onCompleted?.(habit);
    }
  };

  const toggle = async () => {
    await act(
      () => setEntryValue(habit.id, date, value >= 1 ? 0 : 1),
      avoid
        ? value >= 1
          ? `${habit.name}: mégsem történt meg`
          : `${habit.name}: megtörtént`
        : value >= 1
          ? `${habit.name}: visszavonva`
          : `${habit.name}: ${neutral ? 'megtörtént' : 'kész'}`,
      value >= 1 ? 0 : 1,
    );
    // Kerülendőnél rákérdezünk, mi előzte meg.
    if (avoid && value < 1) onEdit('triggers');
  };

  const step = habit.step && habit.step > 0 ? habit.step : 1;
  const adjust = (dir: 1 | -1) =>
    act(() => adjustEntry(habit.id, date, dir * step), `${habit.name}: ${formatValue(habit, Math.max(0, value + dir * step))}`, Math.max(0, value + dir * step));

  const ratio = progressRatio(habit, shownValue, week.sum + (shownValue - value));
  const minRatio = habit.minTarget && habit.target && habit.targetPeriod === 'day' ? habit.minTarget / habit.target : null;

  let subtitle: string;
  if (avoid) {
    if (happened) subtitle = habit.type === 'quantity' ? `${isToday ? 'Ma' : 'Aznap'}: ${formatValue(habit, value)}` : `${isToday ? 'Ma' : 'Aznap'} megtörtént`;
    else {
      const days = lastOccurrence ? daysBetween(lastOccurrence, date) : Math.max(0, daysBetween(startDate, date) + 1);
      subtitle = `${days} napja nem${lastOccurrence ? ` · utoljára: ${formatDayLong(lastOccurrence).split(',')[0]}` : ''}`;
    }
  } else if (habit.type === 'binary') {
    subtitle =
      habit.schedule.kind === 'timesPerWeek'
        ? `${week.count} / ${habit.schedule.timesPerWeek} ezen a héten`
        : value >= 1
          ? neutral
            ? 'Megtörtént'
            : 'Kész'
          : neutral
            ? 'Koppints, ha megtörtént'
            : 'Koppints, ha kész';
  } else {
    subtitle = formatProgress(habit, shownValue, week.sum + (shownValue - value));
    if (habit.minTarget && habit.polarity === 'build') {
      const min = habit.type === 'duration' ? `${minutesOf(habit.minTarget)} perc` : formatAmount(habit.minTarget);
      subtitle += isIdealReached(habit, shownValue) ? ' · ideális ✓' : reached ? ' · minimum megvan' : ` · min. ${min}`;
    }
    if (habit.schedule.kind === 'timesPerWeek') subtitle += ` · ${week.count} / ${habit.schedule.timesPerWeek} a héten`;
  }

  if (!avoid && !neutral && !reached && entry?.skipReason) subtitle = `Kihagyva: ${entry.skipReason.toLowerCase()}`;
  if (happened && entry?.triggers?.length) subtitle += ` · ${entry.triggers.join(', ').toLowerCase()}`;
  const times = entry?.times?.length ? entry.times : entry?.time ? [entry.time] : [];
  if (times.length && (value > 0 || happened)) subtitle += ` · ${times.length > 4 ? `${times.slice(0, 2).join(', ')} … ${times[times.length - 1]}` : times.join(', ')}`;

  const cls = ['habit-card', neutral ? 'is-neutral' : '', reached && !avoid ? 'is-done' : '', happened ? 'is-happened' : '', timer ? 'is-running' : ''].join(' ');
  const style = { '--habit-color': habit.color } as React.CSSProperties;

  const title = (
    <span className="habit-main">
      <span className="habit-icon" aria-hidden="true">
        {habit.icon ?? ''}
      </span>
      <span className="habit-text">
        <span className="habit-name">{habit.name}</span>
        <span className="habit-sub">
          {subtitle}
          {entry?.note && <span className="habit-note"> · „{entry.note}”</span>}
        </span>
        {showWhy && habit.why && !reached && <span className="habit-why">{habit.why}</span>}
      </span>
    </span>
  );

  // Igen/nem szokás (építendő és kerülendő): az egész kártya egyetlen gomb.
  if (habit.type === 'binary') {
    return (
      <li className={cls} style={style}>
        <button
          className="habit-tap"
          onClick={toggle}
          aria-pressed={value >= 1}
          aria-label={`${habit.name}: ${avoid || neutral ? (value >= 1 ? 'megtörtént' : 'nem történt meg') : value >= 1 ? 'kész' : 'nincs kész'}`}
          {...longPress}
        >
          {title}
          <span className={`check ${value >= 1 ? 'checked' : ''} ${avoid ? 'check-avoid' : ''} ${neutral ? 'check-neutral' : ''}`} aria-hidden="true">
            {value >= 1 ? (avoid ? '!' : neutral ? '•' : '✓') : ''}
          </span>
        </button>
        <MoreButton habit={habit} onEdit={onEdit} />
      </li>
    );
  }

  return (
    <li className={cls} style={style}>
      <div className="habit-row" {...longPress}>
        {title}
        <div className="habit-controls">
          {habit.type === 'quantity' && (
            <>
              {(!avoid || value > 0) && (
                <button className="round-btn" onClick={() => adjust(-1)} disabled={value <= 0} aria-label={`${habit.name}: −${formatAmount(step)}`}>
                  −
                </button>
              )}
              <button className="value-btn" onClick={() => onEdit('value')} aria-label={`${habit.name}: pontos érték megadása`}>
                {formatAmount(value)}
              </button>
              <button className="round-btn" onClick={() => adjust(1)} aria-label={`${habit.name}: +${formatAmount(step)}`}>
                +
              </button>
            </>
          )}
          {habit.type === 'duration' && (
            <>
              <button className="value-btn" onClick={() => onEdit('value')} aria-label={`${habit.name}: idő kézi megadása`}>
                {timer ? formatStopwatch(shownValue) : `${minutesOf(value)}′`}
              </button>
              {(isToday || timer) && (
                <button
                  className={`round-btn ${timer ? 'stop' : 'play'}`}
                  onClick={async () => {
                    if (timer) {
                      const { undo, seconds } = await stopTimer(timer.id);
                      toast.show(`${habit.name}: +${minutesOf(seconds)} perc`, { undo });
                    } else {
                      await act(() => startTimer(habit.id, date), `${habit.name}: stopper elindítva`);
                    }
                  }}
                  aria-label={timer ? `${habit.name}: stopper leállítása` : `${habit.name}: stopper indítása`}
                >
                  {timer ? '■' : '▶'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {ratio !== null && (
        <div className="progress" style={minRatio ? ({ '--min': `${minRatio * 100}%` } as React.CSSProperties) : undefined} data-min={minRatio ? '' : undefined} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-label={`${habit.name} haladás`}>
          <div className="progress-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
      <MoreButton habit={habit} onEdit={onEdit} />
    </li>
  );
}

function MoreButton({ habit, onEdit }: { habit: Habit; onEdit: (f: EditFocus) => void }) {
  return (
    <button className="more-btn" onClick={() => onEdit('note')} aria-label={`${habit.name}: megjegyzés, pontos érték, részletek`} title="Megjegyzés, részletek">
      ⋯
    </button>
  );
}

/** Automatikusan számolt szokás: csak kijelzés, nem bejelölhető. */
export function AutoHabitCard({ habit, date, value, records }: { habit: Habit; date: string; value: number | undefined; records: Map<string, SleepRecord> }) {
  const style = { '--habit-color': habit.color } as React.CSSProperties;
  return (
    <li className={`habit-card is-auto ${value === 1 ? 'is-done' : ''}`} style={style}>
      <div className="habit-row">
        <span className="habit-main">
          <span className="habit-icon" aria-hidden="true">
            {habit.icon ?? ''}
          </span>
          <span className="habit-text">
            <span className="habit-name">{habit.name}</span>
            <span className="habit-sub">Automatikus · {autoExplain(habit, records, date)}</span>
          </span>
        </span>
        <span
          className={`check ${value === 1 ? 'checked' : ''}`}
          role="img"
          aria-label={value === undefined ? 'nincs adat' : value === 1 ? 'teljesült' : 'nem teljesült'}
        >
          {value === undefined ? '–' : value === 1 ? '✓' : '✕'}
        </span>
      </div>
      <a className="more-btn" href={`#/szokas/${habit.id}`} aria-label={`${habit.name}: részletek`}>
        ⋯
      </a>
    </li>
  );
}
