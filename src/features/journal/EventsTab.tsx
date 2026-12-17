import { useId, useMemo, useState } from 'react';
import { useDate } from '../../app/DateContext';
import { eventKey, eventNames, suggestEvents } from '../../db/events';
import { addEvent, removeEvent } from '../../db/journal';
import { setSetting } from '../../db/repo';
import { DEFAULT_SYMPTOMS, SYMPTOMS_SETTING } from '../../db/symptoms';
import { useSetting } from '../../ui/hooks';
import type { DayEvent, JournalEntry } from '../../db/types';
import { formatHHmm, maskClock, parseClockInput } from '../../lib/day';
import { formatDayLong } from '../../lib/format';
import { useToast } from '../../ui/Toast';

/** Események (koncert, mozi…) felvétele a kiválasztott napra, a korábbi nevek kiegészítésével. */
export function EventsTab({ entries }: { entries: JournalEntry[] }) {
  const { selectedDate, setSelectedDate, isToday } = useDate();
  const toast = useToast();
  const listId = useId();
  const [name, setName] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [limit, setLimit] = useState(30);

  const names = useMemo(() => eventNames(entries), [entries]);
  const symptoms = useSetting<string[]>(SYMPTOMS_SETTING, DEFAULT_SYMPTOMS);
  const isSymptom = (key: string) => symptoms.some((s) => eventKey(s) === key);
  const toggleSymptom = async (n: { key: string; name: string }) => {
    const on = isSymptom(n.key);
    await setSetting(SYMPTOMS_SETTING, on ? symptoms.filter((s) => eventKey(s) !== n.key) : [...symptoms, n.name]);
    toast.show(on ? `„${n.name}” már nem tünet` : `„${n.name}” tünet lett: a Ma oldalon gyorsgombja van, és az elemzés azt is keresi, mi előzi meg.`);
  };
  const typed = eventKey(name);
  const suggestions = typed ? suggestEvents(names, name).filter((n) => n.key !== typed) : [];
  const showList = focused && suggestions.length > 0;
  const today = entries.find((e) => e.date === selectedDate && e.kind === 'evening')?.events ?? [];
  const history = useMemo(
    () =>
      entries
        .filter((e) => e.kind === 'evening' && e.events?.length)
        .sort((a, b) => b.date.localeCompare(a.date))
        .flatMap((e) => (e.events ?? []).map((ev) => ({ date: e.date, ev }))),
    [entries],
  );

  const pick = (n: string) => {
    setName(n);
    setActive(-1);
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!typed) return toast.show('Add meg az esemény nevét.', { tone: 'error' });
    let t: string | null = null;
    if (time.trim()) {
      const m = parseClockInput(time);
      if (m === null) return toast.show('Az időpontot ÓÓ:PP formában add meg.', { tone: 'error' });
      t = formatHHmm(m);
    }
    // Ha volt már ilyen esemény, a korábbi írásmódot használjuk, hogy egy változó legyen belőle.
    const known = names.find((n) => n.key === typed);
    const finalName = known?.name ?? name;
    const id = await addEvent(selectedDate, finalName, t, note);
    setName('');
    setTime('');
    setNote('');
    toast.show(`Esemény felvéve: ${finalName}`, { undo: () => void removeEvent(selectedDate, id) });
  };

  return (
    <>
      <section className="card">
        <h2>
          Új esemény <span className="muted small">· {isToday ? 'ma' : formatDayLong(selectedDate)}</span>
        </h2>
        <form className="event-form" onSubmit={submit}>
          <div className="combo">
            <label className="field-col">
              <span>Mi volt?</span>
              <input
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showList}
                aria-controls={listId}
                aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
                autoComplete="off"
                maxLength={60}
                enterKeyHint="done"
                placeholder="pl. koncert, mozi, vendégség"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setActive(-1);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                  if (!showList) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActive((a) => (a + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
                  } else if (e.key === 'Enter' && active >= 0) {
                    e.preventDefault();
                    pick(suggestions[active].name);
                  } else if (e.key === 'Escape') {
                    setFocused(false);
                  }
                }}
              />
            </label>
            {showList && (
              <ul className="combo-list" role="listbox" id={listId} aria-label="Korábbi események">
                {suggestions.map((s, i) => (
                  <li
                    key={s.key}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={i === active ? 'active' : ''}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(s.name);
                    }}
                  >
                    <span>{s.name}</span>
                    <span className="muted small">{s.count}×</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {!typed && names.length > 0 && (
            <div className="chips" aria-label="Gyakori események">
              {names.slice(0, 8).map((n) => (
                <button key={n.key} type="button" className="chip" onClick={() => pick(n.name)}>
                  {n.name}
                </button>
              ))}
            </div>
          )}
          <div className="event-form-row">
            <label className="field-col narrow-field">
              <span>Időpont</span>
              <input type="text" inputMode="numeric" autoComplete="off" placeholder="nem kötelező" value={time} onChange={(e) => setTime(maskClock(e.target.value))} />
            </label>
            <label className="field-col">
              <span>Megjegyzés</span>
              <input type="text" maxLength={200} placeholder="nem kötelező" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <button type="submit" className="btn btn-primary">
            Hozzáadás
          </button>
        </form>
        {today.length > 0 && (
          <>
            <h3 className="small muted">Ezen a napon</h3>
            <ul className="plain-list event-list">
              {today.map((ev) => (
                <EventRow key={ev.id} ev={ev} onRemove={() => void removeEvent(selectedDate, ev.id)} />
              ))}
            </ul>
          </>
        )}
      </section>

      {names.length > 0 && (
        <section className="card">
          <h2>Gyakoriság</h2>
          <ul className="plain-list event-freq">
            {names.map((n) => (
              <li key={n.key}>
                <span>{n.name}</span>
                <span className="muted small">
                  {n.count}× · utoljára {formatDayLong(n.lastDate)}
                </span>
                <button
                  type="button"
                  className={`chip chip-small ${isSymptom(n.key) ? 'on' : ''}`}
                  aria-pressed={isSymptom(n.key)}
                  aria-label={`${n.name}: tünet`}
                  onClick={() => void toggleSymptom(n)}
                >
                  tünet
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">Az Elemzésben minden esemény napi 0/1 változó: megnézi, mi változik aznap és másnap (pl. alvás, energia). A „tünet” jelölésűeknél azt is, mi előzi meg őket (pl. alkohol, késői evés).</p>
        </section>
      )}

      {history.length > 0 && (
        <section className="card">
          <h2>Korábbi események</h2>
          <ul className="plain-list event-list">
            {history.slice(0, limit).map(({ date, ev }) => (
              <li key={ev.id}>
                <button type="button" className="link-btn event-date" onClick={() => setSelectedDate(date)} title="Ugrás erre a napra">
                  {formatDayLong(date)}
                </button>
                <span className="event-name">
                  {ev.name}
                  {ev.time && <span className="muted small"> · {ev.time}</span>}
                  {ev.intensity && <span className="muted small"> · erősség {ev.intensity}</span>}
                  {ev.note && <span className="muted small"> · {ev.note}</span>}
                </span>
              </li>
            ))}
          </ul>
          {history.length > limit && (
            <button className="btn" onClick={() => setLimit((l) => l + 30)}>
              Továbbiak
            </button>
          )}
        </section>
      )}

      {names.length === 0 && <div className="card empty">Még nincs esemény. Írd be, mi történt – legközelebb már felajánlja a korábbi neveket.</div>}
    </>
  );
}

function EventRow({ ev, onRemove }: { ev: DayEvent; onRemove: () => void }) {
  return (
    <li>
      <span className="event-name">
        {ev.name}
        {ev.time && <span className="muted small"> · {ev.time}</span>}
                  {ev.intensity && <span className="muted small"> · erősség {ev.intensity}</span>}
        {ev.note && <span className="muted small"> · {ev.note}</span>}
      </span>
      <button type="button" className="icon-btn" aria-label={`${ev.name} törlése`} onClick={onRemove}>
        ×
      </button>
    </li>
  );
}
