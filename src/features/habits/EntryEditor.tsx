import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { setEntry } from '../../db/habits';
import type { Habit, HabitEntry } from '../../db/types';
import { formatDayLong } from '../../lib/format';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { durationToInput, formatAmount, formatValue, parseAmount, parseDurationInput } from './logic';

interface Props {
  habit: Habit | null;
  date: string;
  entry: HabitEntry | undefined;
  onClose: () => void;
  /** A szám koppintásakor csak az érték mező kell, megjegyzés nélkül is mehet. */
  focus?: 'value' | 'note';
}

/** Pontos érték és rövid megjegyzés egy napi bejegyzéshez. */
export function EntryEditor({ habit, date, entry, onClose, focus = 'value' }: Props) {
  const toast = useToast();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!habit) return;
    const v = entry?.value ?? 0;
    setValue(habit.type === 'duration' ? durationToInput(v) : habit.type === 'quantity' ? formatAmount(v) : String(v >= 1 ? 1 : 0));
    setNote(entry?.note ?? '');
    setError(null);
  }, [habit, entry]);

  if (!habit) return null;

  const save = async () => {
    let parsed: number | null;
    if (habit.type === 'duration') parsed = parseDurationInput(value);
    else if (habit.type === 'quantity') parsed = parseAmount(value);
    else parsed = value === '1' ? 1 : 0;
    if (parsed === null) {
      setError(habit.type === 'duration' ? 'Percben („45”) vagy óra:perc formában („1:30”) add meg.' : 'Nem negatív számot adj meg (tizedesvessző is jó).');
      return;
    }
    const undo = await setEntry(habit.id, date, parsed, note);
    onClose();
    toast.show(`${habit.name}: ${formatValue(habit, parsed)}`, { undo });
  };

  const label = habit.type === 'duration' ? 'Idő (perc vagy óra:perc)' : habit.type === 'quantity' ? `Mennyiség${habit.unit ? ` (${habit.unit})` : ''}` : 'Megtörtént';

  return (
    <Modal
      title={habit.name}
      open
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            Mégse
          </button>
          <button className="btn btn-primary" onClick={save}>
            Mentés
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="muted small">{formatDayLong(date)}</p>
        {habit.type === 'binary' ? (
          <div className="segmented" role="radiogroup" aria-label={label}>
            {(['0', '1'] as const).map((v) => (
              <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => setValue(v)}>
                {v === '1' ? (habit.polarity === 'avoid' ? 'Megtörtént' : 'Kész') : habit.polarity === 'avoid' ? 'Nem történt meg' : 'Nincs kész'}
              </button>
            ))}
          </div>
        ) : (
          <label className="field-col">
            <span>{label}</span>
            <input
              type="text"
              inputMode="decimal"
              autoFocus={focus === 'value'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.target.select()}
              aria-invalid={!!error}
            />
          </label>
        )}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        <label className="field-col">
          <span>Megjegyzés (nem kötelező)</span>
          <input type="text" value={note} maxLength={200} autoFocus={focus === 'note' || habit.type === 'binary'} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="submit" hidden />
      </form>
      <p className="row small">
        <Link to={`/szokas/${habit.id}`} onClick={onClose}>
          Részletek
        </Link>
        <Link to={`/szokas/${habit.id}/szerkesztes`} onClick={onClose}>
          Szokás szerkesztése
        </Link>
      </p>
    </Modal>
  );
}
