import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import { DAY_OFF_LABELS, setDayOff, type DayOffs } from '../../db/dayOff';
import { addEnergyCheck, removeEnergyCheck } from '../../db/journal';
import type { DayOffKind } from '../../db/types';
import { formatHHmm } from '../../lib/day';
import { useSetting } from '../../ui/hooks';
import { useToast } from '../../ui/Toast';

const LEVELS = [1, 2, 3, 4, 5];

/** Szabadnap-jelölés és napközbeni gyors energiamérés a Ma oldal tetején. */
export function DayStatus() {
  const { selectedDate, isToday } = useDate();
  const toast = useToast();
  const offs = useSetting<DayOffs>('dayOffs', {});
  const off = offs[selectedDate];
  const [picking, setPicking] = useState(false);
  const checks =
    useLiveQuery(
      async () =>
        (await getDb().journalEntries.where('[date+kind]').equals([selectedDate, 'evening']).first())?.energyChecks ?? [],
      [selectedDate],
    ) ?? [];

  const mark = async (kind: DayOffKind | null) => {
    setPicking(false);
    const undo = await setDayOff(selectedDate, kind);
    toast.show(kind ? `${DAY_OFF_LABELS[kind]}: a sorozatok nem szakadnak meg` : 'Szabadnap-jelölés törölve', { undo });
  };

  const record = async (value: number) => {
    const now = new Date();
    await addEnergyCheck(selectedDate, value, formatHHmm(now.getHours() * 60 + now.getMinutes()));
    toast.show(`Energia most: ${value}`);
  };

  return (
    <section className="day-status" aria-label="A nap állapota">
      {off ? (
        <div className="day-off-note" role="status">
          <span>
            <strong>{DAY_OFF_LABELS[off]}.</strong> A sorozatok nem szakadnak meg, és ez a nap kimarad az elemzésből.
          </span>
          <button className="btn btn-small btn-ghost" onClick={() => mark(null)}>
            Törlés
          </button>
        </div>
      ) : picking ? (
        <div className="day-off-pick" role="group" aria-label="Szabadnap típusa">
          {(Object.keys(DAY_OFF_LABELS) as DayOffKind[]).map((k) => (
            <button key={k} className="chip" onClick={() => mark(k)}>
              {DAY_OFF_LABELS[k]}
            </button>
          ))}
          <button className="chip chip-quiet" onClick={() => setPicking(false)}>
            Mégse
          </button>
        </div>
      ) : null}

      {isToday && (
        <div className="energy-row">
          <span className="energy-label">Energia most</span>
          <div className="energy-buttons" role="group" aria-label="Energia most, 1–5">
            {LEVELS.map((v) => (
              <button key={v} className="energy-btn" onClick={() => record(v)} aria-label={`Energia most: ${v}`}>
                {v}
              </button>
            ))}
          </div>
          {checks.length > 0 && (
            <span className="energy-today" aria-label="Mai mérések">
              {checks.map((c) => (
                <button
                  key={c.time}
                  className="energy-dot"
                  title={`${c.time}: ${c.value} (koppintásra törlés)`}
                  style={{ '--lvl': c.value } as React.CSSProperties}
                  onClick={async () => {
                    await removeEnergyCheck(selectedDate, c.time);
                    toast.show(`Mérés törölve (${c.time})`);
                  }}
                >
                  <span className="sr-only">
                    {c.time}: {c.value}
                  </span>
                </button>
              ))}
            </span>
          )}
        </div>
      )}
      {!off && !picking && (
        <button className="link-btn small day-off-link" onClick={() => setPicking(true)}>
          Szabadnap vagy beteg nap?
        </button>
      )}
    </section>
  );
}
