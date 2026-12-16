import { useEffect, useState } from 'react';
import { setHealthField } from '../../db/journal';
import { maskClock } from '../../lib/day';
import type { HealthDaily } from '../../db/types';
import { useSetting } from '../../ui/hooks';
import { ALL_HEALTH_FIELDS, formatHealthValue, HEALTH_FIELDS, healthValue, parseHealthInput, type HealthField, type HealthFieldDef } from './fields';

const SOURCE_LABELS = { manual: 'kézi', csv: 'CSV', auto: 'automatikus' } as const;

/** A bekapcsolt egészségmezők; mezőnként elhagyáskor ment, hibás értéknél figyelmeztet. */
export function HealthFieldsForm({ date, row, compact = false }: { date: string; row: HealthDaily | undefined; compact?: boolean }) {
  const enabled = useSetting<HealthField[]>('healthFields', ALL_HEALTH_FIELDS);
  return (
    <div className={`health-grid ${compact ? 'compact' : ''}`}>
      {HEALTH_FIELDS.filter((f) => enabled.includes(f.key)).map((f) => (
        <HealthInput key={`${date}-${f.key}`} def={f} date={date} row={row} />
      ))}
    </div>
  );
}

function HealthInput({ def, date, row }: { def: HealthFieldDef; date: string; row: HealthDaily | undefined }) {
  const stored = healthValue(row, def.key);
  const [text, setText] = useState(formatHealthValue(def, stored));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(formatHealthValue(def, stored));
  }, [stored, def, focused]);
  const source = row?.sources?.[def.key];
  const id = `h-${def.key}`;

  const commit = async () => {
    setFocused(false);
    const parsed = parseHealthInput(def, text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    if (parsed.value !== stored) await setHealthField(date, def.key, parsed.value);
    setText(formatHealthValue(def, parsed.value));
  };

  return (
    <label className="health-field" htmlFor={id}>
      <span className="health-label">
        {def.label} <span className="muted">({def.unit})</span>
        {source && source !== 'manual' && <span className="badge">{SOURCE_LABELS[source]}</span>}
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="next"
        placeholder={def.placeholder}
        value={text}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(def.kind === 'int' ? e.target.value : maskClock(e.target.value))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {error && (
        <span id={`${id}-err`} className="error small" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
