import { useState } from 'react';
import { addSuggestions, SUGGESTIONS } from './suggestions';

/** Szokásjavaslatok: koppintással kijelölhetők, egy gombbal felvehetők. */
export function SuggestionPicker({ onDone, doneLabel = 'Felvétel', skipLabel }: { onDone: (added: number) => void; doneLabel?: string; skipLabel?: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <div className="suggestions">
      <ul className="chip-list" aria-label="Szokásjavaslatok">
        {SUGGESTIONS.map((s) => {
          const on = picked.includes(s.key);
          return (
            <li key={s.key}>
              <button
                type="button"
                className={`suggestion ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() => setPicked((p) => (on ? p.filter((k) => k !== s.key) : [...p, s.key]))}
              >
                <span aria-hidden="true">{s.input.icon}</span>
                <span>
                  <strong>{s.label}</strong>
                  <span className="muted small">{s.description}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="stack">
        <button
          className="btn btn-primary btn-large"
          disabled={busy || picked.length === 0}
          onClick={async () => {
            setBusy(true);
            const n = await addSuggestions(picked);
            setBusy(false);
            onDone(n);
          }}
        >
          {doneLabel}
          {picked.length ? ` (${picked.length})` : ''}
        </button>
        {skipLabel && (
          <button className="btn btn-ghost" onClick={() => onDone(0)} disabled={busy}>
            {skipLabel}
          </button>
        )}
      </div>
    </div>
  );
}
