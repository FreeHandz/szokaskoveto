import { stopTimer } from '../../db/habits';
import { useToast } from '../../ui/Toast';
import { formatStopwatch, minutesOf } from './logic';
import { useRunningTimers, useTick } from './useHabitData';

/** A fejlécben látszó futó stopperek; koppintásra leállnak. */
export function RunningTimers() {
  const { timers, habits } = useRunningTimers();
  const now = useTick(timers.length > 0);
  const toast = useToast();
  if (!timers.length) return null;
  return (
    <div className="timers" aria-label="Futó stopperek">
      {timers.map((t) => {
        const h = habits.get(t.habitId);
        const name = h?.name ?? 'Stopper';
        const elapsed = (now - Date.parse(t.startedAt)) / 1000;
        return (
          <button
            key={t.id}
            className="timer-chip"
            style={{ '--habit-color': h?.color ?? 'var(--accent)' } as React.CSSProperties}
            onClick={async () => {
              const { undo, seconds } = await stopTimer(t.id);
              toast.show(`${name}: +${minutesOf(seconds)} perc`, { undo });
            }}
            aria-label={`${name} stopper: ${formatStopwatch(elapsed)}. Leállítás`}
            title="Leállítás"
          >
            <span aria-hidden="true">{h?.icon ?? '⏱'}</span>
            <span className="timer-time">{formatStopwatch(elapsed)}</span>
            <span aria-hidden="true">■</span>
          </button>
        );
      })}
    </div>
  );
}
