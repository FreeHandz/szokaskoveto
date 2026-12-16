import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../../app/PageHeader';
import { getDb } from '../../db/db';
import { createHabit, defaultHabitInput, HABIT_COLORS, setHabitArchived, updateHabit, type HabitInput } from '../../db/habits';
import type { HabitType } from '../../db/types';
import { useToast } from '../../ui/Toast';
import { durationToInput, formatAmount, parseAmount, parseDurationInput, TIME_OF_DAY_LABELS, WEEKDAY_SHORT } from './logic';

const ICONS = ['', '🏃', '🎹', '💧', '📚', '🧘', '🛏️', '🍎', '💊', '✍️', '☕', '🍷', '🚭', '📱', '🌿', '🎸'];

const TYPE_LABELS: Record<HabitType, string> = { binary: 'Igen/nem', quantity: 'Mennyiség', duration: 'Idő' };

/** Új szokás felvétele és meglévő szerkesztése. Kötelező csak a név és a típus. */
export function HabitFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const existing = useLiveQuery(async () => (id ? ((await getDb().habits.get(id)) ?? null) : null), [id]);
  const [form, setForm] = useState<HabitInput>(defaultHabitInput);
  const [targetText, setTargetText] = useState('');
  const [stepText, setStepText] = useState('1');
  const [minText, setMinText] = useState('');
  const others = useLiveQuery(async () => (await getDb().habits.orderBy('order').toArray()).filter((h) => !h.deletedAt && !h.archivedAt && h.id !== id), [id]) ?? [];
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!id);

  useEffect(() => {
    if (!existing || loaded) return;
    const { id: _i, createdAt: _c, updatedAt: _u, deletedAt: _d, order: _o, archivedAt: _a, ...rest } = existing;
    setForm(rest);
    setTargetText(existing.target ? (existing.type === 'duration' ? durationToInput(existing.target) : formatAmount(existing.target)) : '');
    setStepText(existing.step ? formatAmount(existing.step) : '1');
    setMinText(existing.minTarget ? (existing.type === 'duration' ? durationToInput(existing.minTarget) : formatAmount(existing.minTarget)) : '');
    setLoaded(true);
  }, [existing, loaded]);

  if (id && existing === undefined) return null;
  // Az automatikus szokások beállításai a Napló beállításai között vannak.
  if (existing?.auto) return <Navigate to="/beallitasok/naplo" replace />;
  if (id && existing === null) return <p className="card empty">A szokás nem található.</p>;

  const set = <K extends keyof HabitInput>(key: K, value: HabitInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const name = form.name.trim();
    if (!name) return setError('Adj nevet a szokásnak.');
    let target: number | null = null;
    if (targetText.trim() && form.type !== 'binary') {
      target = form.type === 'duration' ? parseDurationInput(targetText) : parseAmount(targetText);
      if (!target) return setError(form.type === 'duration' ? 'A cél percben („45”) vagy óra:percben („1:30”) adható meg.' : 'A cél pozitív szám legyen.');
    }
    let minTarget: number | null = null;
    if (minText.trim() && form.type !== 'binary' && form.polarity === 'build' && form.targetPeriod === 'day') {
      minTarget = form.type === 'duration' ? parseDurationInput(minText) : parseAmount(minText);
      if (!minTarget) return setError('A minimum pozitív szám legyen.');
      if (target && minTarget >= target) return setError('A minimum legyen kisebb az ideális célnál.');
    }
    let step: number | null = null;
    if (form.type === 'quantity') {
      step = parseAmount(stepText);
      if (!step) return setError('A lépésköz pozitív szám legyen (pl. 0,25).');
    }
    if (form.schedule.kind === 'days' && form.schedule.days.length === 0) return setError('Válassz legalább egy napot.');
    const input: HabitInput = {
      ...form,
      name,
      target,
      minTarget,
      why: form.why?.trim() || null,
      chainAfter: form.chainAfter || null,
      step,
      unit: form.type === 'duration' ? 'perc' : form.type === 'quantity' ? form.unit?.trim() || null : null,
      targetPeriod: form.type === 'binary' ? 'day' : form.targetPeriod,
    };
    if (existing) {
      const undo = await updateHabit(existing.id, input);
      toast.show('Szokás mentve.', { undo });
      navigate(-1);
    } else {
      await createHabit(input);
      toast.show(`Felvéve: ${name}`);
      navigate('/');
    }
  };

  const s = form.schedule;

  return (
    <div className="page">
      <PageHeader title={existing ? 'Szokás szerkesztése' : 'Új szokás'} back={existing ? `/szokas/${existing.id}` : '/'} />
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field-col">
          <span>Név</span>
          <input type="text" value={form.name} autoFocus={!existing} maxLength={60} onChange={(e) => set('name', e.target.value)} required />
        </label>

        <fieldset>
          <legend>Mérés</legend>
          <div className="segmented" role="radiogroup" aria-label="Mérési típus">
            {(Object.keys(TYPE_LABELS) as HabitType[]).map((t) => (
              <button
                type="button"
                key={t}
                role="radio"
                aria-checked={form.type === t}
                className={form.type === t ? 'active' : ''}
                disabled={!!existing && existing.type !== t}
                title={existing && existing.type !== t ? 'A mérési típus utólag nem változtatható (a régi adatok miatt)' : undefined}
                onClick={() => set('type', t)}
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Irány</legend>
          <div className="segmented" role="radiogroup" aria-label="Építendő, kerülendő vagy semleges">
            {(
              [
                ['build', 'Építendő'],
                ['avoid', 'Kerülendő'],
                ['neutral', 'Semleges'],
              ] as const
            ).map(([p, label]) => (
              <button type="button" key={p} role="radio" aria-checked={form.polarity === p} className={form.polarity === p ? 'active' : ''} onClick={() => set('polarity', p)}>
                {label}
              </button>
            ))}
          </div>
          {form.polarity === 'avoid' && <p className="muted small">Alapból „nem csináltam”; koppintással jelzed, ha mégis megtörtént.</p>}
          {form.polarity === 'neutral' && (
            <p className="muted small">Se jó, se rossz, csak követed (pl. kávé, utazás, randevú). Nincs cél és sorozat, nem színeződik; az elemzés viszont megmutatja, mivel jár együtt.</p>
          )}
        </fieldset>

        {form.type === 'quantity' && (
          <div className="field-grid">
            <label className="field-col">
              <span>Mértékegység</span>
              <input type="text" value={form.unit ?? ''} placeholder="pl. l, db, oldal" maxLength={12} onChange={(e) => set('unit', e.target.value)} />
            </label>
            <label className="field-col">
              <span>Lépésköz (+/−)</span>
              <input type="text" inputMode="decimal" value={stepText} onChange={(e) => setStepText(e.target.value)} />
            </label>
          </div>
        )}

        {form.type !== 'binary' && (
          <div className="field-grid">
            <label className="field-col">
              <span>Cél {form.type === 'duration' ? '(perc vagy óra:perc)' : form.unit ? `(${form.unit})` : ''}</span>
              <input
                type="text"
                inputMode="decimal"
                value={targetText}
                placeholder={form.polarity !== 'build' ? 'nem kötelező' : 'pl. ' + (form.type === 'duration' ? '45' : '2')}
                onChange={(e) => setTargetText(e.target.value)}
              />
            </label>
            <label className="field-col">
              <span>Célidőszak</span>
              <select value={form.targetPeriod} onChange={(e) => set('targetPeriod', e.target.value as 'day' | 'week')}>
                <option value="day">naponta</option>
                <option value="week">hetente</option>
              </select>
            </label>
            {form.type === 'quantity' && form.polarity === 'build' && (
              <label className="check-row">
                <input type="checkbox" checked={!!form.measure} onChange={(e) => set('measure', e.target.checked)} />
                <span>
                  Mérés (pl. testsúly)
                  <span className="muted small block">A kimaradt nap hiányzó adatnak számít az elemzésben, nem nullának.</span>
                </span>
              </label>
            )}
            {form.polarity === 'build' && form.targetPeriod === 'day' && (
              <label className="field-col">
                <span>Minimum (rossz napokra)</span>
                <input type="text" inputMode="decimal" value={minText} placeholder={form.type === 'duration' ? 'pl. 10' : 'nem kötelező'} onChange={(e) => setMinText(e.target.value)} />
                <span className="muted small">A minimum is sikernek számít, a fenti cél az ideális.</span>
              </label>
            )}
          </div>
        )}

        <fieldset>
          <legend>Ütemezés</legend>
          <div className="segmented" role="radiogroup" aria-label="Ütemezés">
            {(
              [
                ['daily', 'Minden nap'],
                ['days', 'Adott napokon'],
                ['timesPerWeek', 'Heti N-szer'],
              ] as const
            ).map(([k, label]) => (
              <button
                type="button"
                key={k}
                role="radio"
                aria-checked={s.kind === k}
                className={s.kind === k ? 'active' : ''}
                onClick={() =>
                  set('schedule', k === 'daily' ? { kind: 'daily' } : k === 'days' ? { kind: 'days', days: s.kind === 'days' ? s.days : [0, 2, 4] } : { kind: 'timesPerWeek', timesPerWeek: s.kind === 'timesPerWeek' ? s.timesPerWeek : 3 })
                }
              >
                {label}
              </button>
            ))}
          </div>
          {s.kind === 'days' && (
            <div className="weekday-picker" role="group" aria-label="Napok">
              {WEEKDAY_SHORT.map((label, i) => {
                const on = s.days.includes(i);
                return (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={on}
                    className={on ? 'on' : ''}
                    onClick={() => set('schedule', { kind: 'days', days: on ? s.days.filter((d) => d !== i) : [...s.days, i].sort() })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          {s.kind === 'timesPerWeek' && (
            <div className="field-col">
              <span id="times-per-week-label">Alkalom hetente</span>
              <div className="segmented" role="radiogroup" aria-labelledby="times-per-week-label">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <button
                    type="button"
                    key={n}
                    role="radio"
                    aria-checked={s.timesPerWeek === n}
                    aria-label={`Hetente ${n}×`}
                    className={s.timesPerWeek === n ? 'active' : ''}
                    onClick={() => set('schedule', { kind: 'timesPerWeek', timesPerWeek: n })}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
        </fieldset>

        <label className="field-col">
          <span>Miért csinálom? (nem kötelező)</span>
          <input type="text" value={form.why ?? ''} maxLength={140} placeholder="pl. Hogy a koncerten magabiztos legyek." onChange={(e) => set('why', e.target.value)} />
          <span className="muted small">Gyengébb napokon (ha előző nap kimaradt, vagy alacsony a reggeli energiád) megjelenik a kártyán.</span>
        </label>

        {others.length > 0 && (
          <label className="field">
            <span>Ezután jön (szokásláncolás)</span>
            <select value={form.chainAfter ?? ''} onChange={(e) => set('chainAfter', e.target.value || null)}>
              <option value="">— nincs —</option>
              {others.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} után
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="field">
          <span>Napszak</span>
          <select value={form.timeOfDay} onChange={(e) => set('timeOfDay', e.target.value as HabitInput['timeOfDay'])}>
            {Object.entries(TIME_OF_DAY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend>Szín és ikon</legend>
          <div className="swatches" role="radiogroup" aria-label="Szín">
            {HABIT_COLORS.map((c, i) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={form.color === c}
                aria-label={`${i + 1}. szín`}
                className={`swatch ${form.color === c ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => set('color', c)}
              />
            ))}
          </div>
          <div className="icon-picker" role="radiogroup" aria-label="Ikon">
            {ICONS.map((ic) => (
              <button
                type="button"
                key={ic || 'none'}
                role="radio"
                aria-checked={(form.icon ?? '') === ic}
                aria-label={ic || 'nincs ikon'}
                className={(form.icon ?? '') === ic ? 'on' : ''}
                onClick={() => set('icon', ic || null)}
              >
                {ic || '∅'}
              </button>
            ))}
          </div>
        </fieldset>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button type="submit" className="btn btn-primary">
            {existing ? 'Mentés' : 'Felvétel'}
          </button>
          {existing && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                const undo = await setHabitArchived(existing.id, !existing.archivedAt);
                toast.show(existing.archivedAt ? 'Visszaállítva a listára.' : 'Archiválva. A régi adatai megmaradnak.', { undo });
                navigate('/beallitasok/szokasok');
              }}
            >
              {existing.archivedAt ? 'Archiválás visszavonása' : 'Archiválás'}
            </button>
          )}
        </div>
        {existing && <p className="muted small">Szokást törölni nem lehet, csak archiválni, hogy az elemzéshez a régi adatok megmaradjanak.</p>}
      </form>
    </div>
  );
}
