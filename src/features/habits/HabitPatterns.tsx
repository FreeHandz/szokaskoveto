import { entryTimes } from '../../db/habits';
import type { Habit, HabitEntry } from '../../db/types';
import { parseHHmm } from '../../lib/day';

/** Gyakoriság szerint csökkenő lista. */
export function countBy(items: string[]): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const x of items) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'hu'));
}

const SLOTS = [
  { label: 'Reggel (4–10)', from: 4 * 60, to: 10 * 60 },
  { label: 'Napközben (10–14)', from: 10 * 60, to: 14 * 60 },
  { label: 'Délután (14–18)', from: 14 * 60, to: 18 * 60 },
  { label: 'Este (18–22)', from: 18 * 60, to: 22 * 60 },
  { label: 'Késő este (22–4)', from: 22 * 60, to: 28 * 60 },
];

export function timeSlots(times: string[]): Array<[string, number]> {
  const counts = SLOTS.map((s) => [s.label, 0] as [string, number]);
  for (const t of times) {
    let m = parseHHmm(t);
    if (m === null) continue;
    if (m < 4 * 60) m += 24 * 60;
    const i = SLOTS.findIndex((s) => m! >= s.from && m! < s.to);
    if (i >= 0) counts[i][1]++;
  }
  return counts;
}

function Bars({ rows, total }: { rows: Array<[string, number]>; total: number }) {
  return (
    <ul className="hbars">
      {rows.map(([label, n]) => (
        <li key={label}>
          <span className="hbar-label">{label}</span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
          </span>
          <span className="hbar-n num">{n}</span>
        </li>
      ))}
    </ul>
  );
}

/** Mikor szokott történni, mi miatt marad ki, és mi előzi meg (kerülendőnél). */
export function HabitPatterns({ habit, entries }: { habit: Habit; entries: HabitEntry[] }) {
  const times = entries.flatMap((e) => entryTimes(e));
  const skips = countBy(entries.filter((e) => e.value <= 0 && e.skipReason).map((e) => e.skipReason!));
  const triggers = countBy(entries.filter((e) => e.value > 0).flatMap((e) => e.triggers ?? []));
  const triggerDays = entries.filter((e) => e.value > 0 && e.triggers?.length).length;
  if (!times.length && !skips.length && !triggers.length) return null;
  const skipTotal = skips.reduce((s, [, n]) => s + n, 0);
  return (
    <section className="card">
      <h2>Minták</h2>
      {times.length > 0 && (
        <>
          <h3 className="section-label">Mikor {habit.polarity === 'avoid' ? 'fordul elő' : 'csinálod'} ({times.length} alkalom)</h3>
          <Bars rows={timeSlots(times)} total={times.length} />
        </>
      )}
      {skips.length > 0 && (
        <>
          <h3 className="section-label">Miért marad ki ({skipTotal} nap)</h3>
          <Bars rows={skips} total={skipTotal} />
        </>
      )}
      {triggers.length > 0 && (
        <>
          <h3 className="section-label">Mi előzte meg ({triggerDays} alkalom)</h3>
          <Bars rows={triggers} total={triggerDays} />
          <p className="muted small">Egy alkalomhoz több ok is tartozhat.</p>
        </>
      )}
    </section>
  );
}
