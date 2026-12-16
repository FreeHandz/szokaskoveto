import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEFAULT_SKIP_REASONS, DEFAULT_TRIGGERS, setEntry, setSkipReason } from '../../db/habits';
import { setSetting } from '../../db/repo';
import type { Habit, HabitEntry } from '../../db/types';
import { formatHHmm, maskClock, parseClockInput } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { useSetting } from '../../ui/hooks';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import type { EditFocus } from './HabitCard';
import { durationToInput, formatAmount, formatValue, parseAmount, parseDurationInput } from './logic';

interface Props {
  habit: Habit | null;
  date: string;
  entry: HabitEntry | undefined;
  onClose: () => void;
  /** A szám koppintásakor csak az érték mező kell; kerülendő bejelölése után a kiváltó okok. */
  focus?: EditFocus;
}

/** Pontos érték, időpont, megjegyzés; építendőnél a kihagyás oka, kerülendőnél a kiváltó okok. */
export function EntryEditor({ habit, date, entry, onClose, focus = 'value' }: Props) {
  const toast = useToast();
  const reasons = useSetting<string[]>('skipReasons', DEFAULT_SKIP_REASONS);
  const triggerList = useSetting<string[]>('avoidTriggers', DEFAULT_TRIGGERS);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [time, setTime] = useState('');
  /** Több koppintás időpontjai (ha vannak); ilyenkor egyenként törölhetők az egyetlen időpont mező helyett. */
  const [tapTimes, setTapTimes] = useState<string[]>([]);
  const [triggers, setTriggers] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!habit) return;
    const v = entry?.value ?? 0;
    setValue(habit.type === 'duration' ? durationToInput(v) : habit.type === 'quantity' ? formatAmount(v) : String(v >= 1 ? 1 : 0));
    setNote(entry?.note ?? '');
    setTime(entry?.time ?? '');
    setTapTimes(entry?.times && entry.times.length > 1 ? entry.times : []);
    setTriggers(entry?.triggers ?? []);
    setCustom('');
    setError(null);
  }, [habit, entry]);

  if (!habit) return null;
  const avoid = habit.polarity === 'avoid';
  const neutral = habit.polarity === 'neutral';

  const parseValue = (): number | null => {
    if (habit.type === 'duration') return parseDurationInput(value);
    if (habit.type === 'quantity') return parseAmount(value);
    return value === '1' ? 1 : 0;
  };
  const positive = (parseValue() ?? 0) > 0;

  const save = async () => {
    const parsed = parseValue();
    if (parsed === null) {
      setError(habit.type === 'duration' ? 'Percben („45”) vagy óra:perc formában („1:30”) add meg.' : 'Nem negatív számot adj meg (tizedesvessző is jó).');
      return;
    }
    let t: string | null | undefined = undefined;
    if (parsed > 0 && entry?.times && entry.times.length > 1) {
      const undo = await setEntry(habit.id, date, parsed, note, { times: tapTimes, time: tapTimes[0] ?? null, ...(avoid ? { triggers } : {}) });
      onClose();
      toast.show(`${habit.name}: ${formatValue(habit, parsed)}`, { undo });
      return;
    }
    if (parsed > 0) {
      if (time.trim()) {
        const m = parseClockInput(time);
        if (m === null) return setError('Az időpontot ÓÓ:PP formában add meg (pl. 18:30).');
        t = formatHHmm(m);
      } else t = null;
    }
    const undo = await setEntry(habit.id, date, parsed, note, { ...(t !== undefined ? { time: t } : {}), ...(avoid ? { triggers } : {}) });
    onClose();
    toast.show(`${habit.name}: ${formatValue(habit, parsed)}`, { undo });
  };

  const skip = async (reason: string) => {
    const same = entry?.skipReason === reason;
    const undo = await setSkipReason(habit.id, date, same ? null : reason);
    onClose();
    toast.show(same ? `${habit.name}: kihagyás oka törölve` : `${habit.name}: kihagyva (${reason.toLowerCase()})`, { undo });
  };

  const addCustom = async (key: 'skipReasons' | 'avoidTriggers', list: string[]) => {
    const name = custom.trim();
    if (!name) return;
    if (!list.some((x) => x.toLowerCase() === name.toLowerCase())) await setSetting(key, [...list, name]);
    setCustom('');
    if (key === 'avoidTriggers') setTriggers((xs) => (xs.includes(name) ? xs : [...xs, name]));
    else await skip(name);
  };

  const label = habit.type === 'duration' ? 'Idő (perc vagy óra:perc)' : habit.type === 'quantity' ? `Mennyiség${habit.unit ? ` (${habit.unit})` : ''}` : 'Megtörtént';

  return (
    <Modal
      title={focus === 'triggers' ? `${habit.name}: mi előzte meg?` : habit.name}
      open
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {focus === 'triggers' ? 'Kihagyás' : 'Mégse'}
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
        {focus !== 'triggers' &&
          (habit.type === 'binary' ? (
            <div className="segmented" role="radiogroup" aria-label={label}>
              {(['0', '1'] as const).map((v) => (
                <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => setValue(v)}>
                  {v === '1' ? (avoid || neutral ? 'Megtörtént' : 'Kész') : avoid || neutral ? 'Nem történt meg' : 'Nincs kész'}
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
          ))}

        {avoid && positive && (
          <fieldset className="chip-field">
            {focus !== 'triggers' && <legend>Mi előzte meg?</legend>}
            <div className="chips">
              {triggerList.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`chip ${triggers.includes(t) ? 'on' : ''}`}
                  aria-pressed={triggers.includes(t)}
                  onClick={() => setTriggers((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))}
                >
                  {t}
                </button>
              ))}
              <CustomChip value={custom} onChange={setCustom} onAdd={() => addCustom('avoidTriggers', triggerList)} />
            </div>
          </fieldset>
        )}

        {habit.polarity === 'build' && !positive && focus !== 'triggers' && (
          <fieldset className="chip-field">
            <legend>Kihagytad? Miért? (egy koppintás)</legend>
            <div className="chips">
              {reasons.map((r) => (
                <button type="button" key={r} className={`chip ${entry?.skipReason === r ? 'on' : ''}`} aria-pressed={entry?.skipReason === r} onClick={() => skip(r)}>
                  {r}
                </button>
              ))}
              <CustomChip value={custom} onChange={setCustom} onAdd={() => addCustom('skipReasons', reasons)} />
            </div>
          </fieldset>
        )}

        {positive && entry?.times && entry.times.length > 1 && (
          <div className="field-col">
            <span>Időpontok ({tapTimes.length})</span>
            <div className="chips">
              {tapTimes.map((t, i) => (
                <button type="button" key={`${t}-${i}`} className="chip" aria-label={`${t} törlése`} onClick={() => setTapTimes(tapTimes.filter((_, j) => j !== i))}>
                  {t} ×
                </button>
              ))}
              {tapTimes.length === 0 && <span className="muted small">nincs időpont</span>}
            </div>
          </div>
        )}

        {positive && !(entry?.times && entry.times.length > 1) && (
          <label className="field-col narrow-field">
            <span>Időpont</span>
            <input type="text" inputMode="numeric" autoComplete="off" placeholder="ÓÓ:PP" value={time} onChange={(e) => setTime(maskClock(e.target.value))} />
          </label>
        )}

        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        <label className="field-col">
          <span>Megjegyzés (nem kötelező)</span>
          <input type="text" value={note} maxLength={200} autoFocus={focus === 'note' && habit.type !== 'binary'} onChange={(e) => setNote(e.target.value)} />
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

function CustomChip({ value, onChange, onAdd }: { value: string; onChange: (v: string) => void; onAdd: () => void }) {
  return (
    <input
      className="chip-input"
      type="text"
      value={value}
      placeholder="+ saját"
      aria-label="Saját ok hozzáadása"
      maxLength={30}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onAdd();
        }
      }}
    />
  );
}
