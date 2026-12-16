import { useEffect, useState } from 'react';
import { setSleepTimes } from '../../db/journal';
import { formatHHmm, maskClock, parseClockInput } from '../../lib/day';
import { HealthFieldsForm } from '../health/HealthFieldsForm';
import { ScaleRow } from './ScaleRow';
import { ratedCount, useJournalDay } from './useJournal';

/** Reggeli check-in: két skála, lefekvés és ébredés ideje, kinyitható Garmin-sor. */
export function MorningCard({ date, onCollapse }: { date: string; onCollapse?: () => void }) {
  const day = useJournalDay(date, 'morning');
  const [garminOpen, setGarminOpen] = useState(false);
  if (!day) return null;
  const rated = ratedCount(day.metrics, day.entry);
  const complete = rated === day.metrics.length && day.metrics.length > 0;

  return (
    <section className="card morning" aria-label="Reggeli check-in">
      <div className="section-head">
        <h2>Reggeli check-in</h2>
        {complete && onCollapse && (
          <button className="btn btn-small btn-ghost" onClick={onCollapse}>
            Kész
          </button>
        )}
      </div>
      {day.metrics.map((m) => (
        <ScaleRow key={m.id} metric={m} date={date} kind="morning" value={day.entry?.ratings[m.id]} />
      ))}
      <div className="time-row">
        <TimeInput label="Lefekvés" value={day.entry?.bedTime ?? null} garmin={day.health?.bedTime ?? null} onSave={(v) => setSleepTimes(date, { bedTime: v })} />
        <TimeInput label="Ébredés" value={day.entry?.wakeTime ?? null} garmin={day.health?.wakeTime ?? null} onSave={(v) => setSleepTimes(date, { wakeTime: v })} />
      </div>
      <button className="disclosure" aria-expanded={garminOpen} onClick={() => setGarminOpen((o) => !o)}>
        {garminOpen ? '▾' : '▸'} Garmin-adatok
      </button>
      {garminOpen && <HealthFieldsForm date={date} row={day.health} compact />}
    </section>
  );
}

/** ÓÓ:PP mező; ha nincs saját érték, a Garmin-adat látszik benne előre kitöltve. */
function TimeInput({ label, value, garmin, onSave }: { label: string; value: string | null; garmin: string | null; onSave: (v: string | null) => unknown }) {
  const shown = value ?? garmin ?? '';
  const [text, setText] = useState(shown);
  const [error, setError] = useState(false);
  useEffect(() => setText(shown), [shown]);
  return (
    <label className="field-col time-field">
      <span>
        {label}
        {!value && garmin ? <span className="muted"> (Garmin)</span> : null}
      </span>
      <input
        type="text"
        inputMode="numeric"
        placeholder="ÓÓ:PP"
        value={text}
        aria-invalid={error}
        autoComplete="off"
        onChange={(e) => setText(maskClock(e.target.value))}
        onBlur={() => {
          const t = text.trim();
          if (!t) {
            setError(false);
            if (value) void onSave(null);
            return;
          }
          const m = parseClockInput(t);
          setError(m === null);
          if (m !== null && formatHHmm(m) !== value) void onSave(formatHHmm(m));
        }}
      />
    </label>
  );
}
