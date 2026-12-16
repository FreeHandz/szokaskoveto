import { useState } from 'react';
import type { Habit } from '../../db/types';
import { addDays, startOfWeek } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { formatValue, heatLevel, WEEKDAY_SHORT, type ValueMap } from './logic';

const MONTHS = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'];

/**
 * Naptár-hőtérkép az elmúlt 12 hónapról: oszlop = hét (hétfőtől), sor = nap.
 * Egyetlen szín (a szokásé) világostól sötétig; kerülendőnél az előfordulás jelölt.
 */
export function Heatmap({ habit, values, notes, today, start }: { habit: Habit; values: ValueMap; notes: Map<string, string>; today: string; start: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const first = startOfWeek(addDays(today, -364));
  const weeks: string[][] = [];
  for (let w = first; w <= today; w = addDays(w, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  }
  const cell = 13;
  const gap = 3;
  const left = 26;
  const top = 16;
  const width = left + weeks.length * (cell + gap);
  const height = top + 7 * (cell + gap);

  const describe = (d: string) => {
    const v = values.get(d);
    const note = notes.get(d);
    if (d < start) return `${formatDayLong(d)}: a szokás még nem létezett`;
    const text =
      habit.polarity === 'avoid'
        ? (v ?? 0) > 0
          ? `megtörtént${habit.type === 'quantity' ? ` (${formatValue(habit, v!)})` : ''}`
          : 'nem történt meg'
        : v === undefined
          ? 'nincs adat'
          : formatValue(habit, v);
    return `${formatDayLong(d)}: ${text}${note ? ` – „${note}”` : ''}`;
  };

  return (
    <div className="heatmap">
      <div className="heatmap-scroll">
        <svg width={width} height={height} role="img" aria-label={`${habit.name} az elmúlt 12 hónapban`} style={{ '--habit-color': habit.color } as React.CSSProperties}>
          {weeks.map((days, wi) => {
            const d0 = days[0];
            const showMonth = wi === 0 || d0.slice(5, 7) !== weeks[wi - 1][0].slice(5, 7);
            return showMonth ? (
              <text key={`m${wi}`} x={left + wi * (cell + gap)} y={11} className="heat-label">
                {MONTHS[Number(d0.slice(5, 7)) - 1]}
              </text>
            ) : null;
          })}
          {[0, 2, 4].map((r) => (
            <text key={r} x={0} y={top + r * (cell + gap) + 10} className="heat-label">
              {WEEKDAY_SHORT[r]}
            </text>
          ))}
          {weeks.map((days, wi) =>
            days.map((d, di) => {
              if (d > today) return null;
              const before = d < start;
              const lvl = before ? null : heatLevel(habit, values.get(d));
              const cls = before ? 'heat-none' : lvl === -1 ? 'heat-bad' : habit.polarity === 'avoid' ? 'heat-clean' : `heat-${lvl}`;
              return (
                <rect
                  key={d}
                  x={left + wi * (cell + gap)}
                  y={top + di * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx={3}
                  className={`heat ${cls} ${hover === d ? 'heat-hover' : ''}`}
                  onPointerEnter={() => setHover(d)}
                  onPointerLeave={() => setHover((h) => (h === d ? null : h))}
                >
                  <title>{describe(d)}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
      <p className="muted small heat-caption" aria-live="polite">
        {hover ? describe(hover) : habit.polarity === 'avoid' ? 'Színes: tiszta nap · piros: megtörtént' : 'Sötétebb = közelebb a célhoz'}
      </p>
    </div>
  );
}
