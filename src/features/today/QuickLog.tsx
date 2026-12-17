import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import { eventKey } from '../../db/events';
import { addEvent, addFeeling, removeEvent, removeFeeling } from '../../db/journal';
import { setSetting } from '../../db/repo';
import { DEFAULT_SYMPTOMS, FEELINGS, INTENSITY_LABELS, SYMPTOMS_SETTING, feelingValence } from '../../db/symptoms';
import { formatHHmm } from '../../lib/day';
import { useSetting } from '../../ui/hooks';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';

const LEVELS = [1, 2, 3, 4, 5];

function nowHHmm(): string {
  const d = new Date();
  return formatHHmm(d.getHours() * 60 + d.getMinutes());
}

type Open = { kind: 'symptom'; name: string } | { kind: 'feeling' } | { kind: 'newSymptom' } | null;

/** Napközbeni gyors rögzítés: tünetek (erősséggel) és érzések. */
export function QuickLog() {
  const { selectedDate, isToday } = useDate();
  const toast = useToast();
  const symptoms = useSetting<string[]>(SYMPTOMS_SETTING, DEFAULT_SYMPTOMS);
  const entry = useLiveQuery(
    async () => getDb().journalEntries.where('[date+kind]').equals([selectedDate, 'evening']).first(),
    [selectedDate],
  );
  const events = entry && !entry.deletedAt ? (entry.events ?? []) : [];
  const feelings = entry && !entry.deletedAt ? (entry.feelings ?? []) : [];

  const [open, setOpen] = useState<Open>(null);
  const [intensity, setIntensity] = useState<number | null>(null);
  const [feeling, setFeeling] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [newName, setNewName] = useState('');

  const close = () => {
    setOpen(null);
    setIntensity(null);
    setFeeling(null);
    setNote('');
    setNewName('');
  };

  const countOf = (name: string) => events.filter((e) => eventKey(e.name) === eventKey(name)).length;

  const save = async () => {
    if (!open) return;
    if (open.kind === 'newSymptom') {
      const name = newName.trim().replace(/\s+/g, ' ');
      if (!name) return toast.show('Add meg a tünet nevét.', { tone: 'error' });
      if (!symptoms.some((s) => eventKey(s) === eventKey(name))) await setSetting(SYMPTOMS_SETTING, [...symptoms, name]);
      close();
      return toast.show(`Új tünet: ${name}`);
    }
    if (!intensity) return toast.show('Válaszd ki az erősséget.', { tone: 'error' });
    const time = isToday ? nowHHmm() : null;
    if (open.kind === 'symptom') {
      const id = await addEvent(selectedDate, open.name, time, note, intensity);
      toast.show(`${open.name} rögzítve (${intensity})`, { undo: () => void removeEvent(selectedDate, id) });
    } else {
      if (!feeling) return toast.show('Válaszd ki, mit érzel.', { tone: 'error' });
      const id = await addFeeling(selectedDate, feeling, intensity, time, note);
      toast.show(`Érzés rögzítve: ${feeling} (${intensity})`, { undo: () => void removeFeeling(selectedDate, id) });
    }
    close();
  };

  const removeSymptom = async (name: string) => {
    await setSetting(
      SYMPTOMS_SETTING,
      symptoms.filter((s) => eventKey(s) !== eventKey(name)),
    );
    close();
    toast.show(`„${name}” lekerült a tünetek közül; a korábbi bejegyzések megmaradnak eseményként.`);
  };

  const title = !open ? '' : open.kind === 'symptom' ? open.name : open.kind === 'feeling' ? 'Mit érzel most?' : 'Új tünet';

  return (
    <section className="quick-log" aria-label="Napközbeni rögzítés">
      <div className="quick-row">
        <span className="quick-label">Tünet</span>
        <div className="chips">
          {symptoms.map((s) => {
            const n = countOf(s);
            return (
              <button
                key={s}
                type="button"
                className={`chip symptom-chip ${n ? 'on' : ''}`}
                aria-label={`${s} rögzítése${n ? `, ezen a napon ${n}×` : ''}`}
                onClick={() => setOpen({ kind: 'symptom', name: s })}
              >
                {s}
                {n > 0 && <span className="chip-count">{n}</span>}
              </button>
            );
          })}
          <button type="button" className="chip chip-quiet" aria-label="Új tünet felvétele" onClick={() => setOpen({ kind: 'newSymptom' })}>
            + tünet
          </button>
        </div>
      </div>

      <div className="quick-row">
        <span className="quick-label">Érzés</span>
        <div className="chips">
          {feelings.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip feeling-chip ${feelingValence(f.name) ?? ''}`}
              title="Koppintásra törlés"
              aria-label={`${f.name}, erősség ${f.intensity}${f.time ? `, ${f.time}` : ''}; törlés`}
              onClick={async () => {
                await removeFeeling(selectedDate, f.id);
                toast.show(`Érzés törölve: ${f.name}`);
              }}
            >
              {f.name} {f.intensity}
              {f.time && <span className="muted"> · {f.time}</span>}
            </button>
          ))}
          <button type="button" className="chip chip-quiet" onClick={() => setOpen({ kind: 'feeling' })}>
            + érzés {isToday ? 'most' : ''}
          </button>
        </div>
      </div>

      <Modal
        title={title}
        open={!!open}
        onClose={close}
        actions={
          <>
            <button type="button" className="btn" onClick={close}>
              Mégse
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void save()}>
              Mentés
            </button>
          </>
        }
      >
        {open?.kind === 'newSymptom' && (
          <label className="field-col">
            <span>Mi az, aminek az okát keresed?</span>
            <input
              type="text"
              maxLength={60}
              autoComplete="off"
              placeholder="pl. fejfájás, puffadás"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
          </label>
        )}
        {open?.kind === 'feeling' && (
          <fieldset className="chip-field">
            <legend>Érzés</legend>
            <div className="chips">
              {FEELINGS.map(([name, v]) => (
                <button
                  key={name}
                  type="button"
                  className={`chip feeling-chip ${v} ${feeling === name ? 'on' : ''}`}
                  aria-pressed={feeling === name}
                  onClick={() => setFeeling(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {(open?.kind === 'symptom' || open?.kind === 'feeling') && (
          <>
            <p className="muted small quick-intensity-label">Mennyire erős? {intensity ? `– ${INTENSITY_LABELS[intensity - 1]}` : ''}</p>
            <div className="segmented intensity-pick" role="radiogroup" aria-label="Erősség, 1–5">
              {LEVELS.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={intensity === v}
                  aria-label={`${v} – ${INTENSITY_LABELS[v - 1]}`}
                  className={intensity === v ? 'active' : ''}
                  onClick={() => setIntensity(v)}
                >
                  {v}
                </button>
              ))}
            </div>
            <label className="field-col">
              <span>Megjegyzés</span>
              <input
                type="text"
                maxLength={200}
                placeholder={open.kind === 'symptom' ? 'pl. mit ettél előtte (nem kötelező)' : 'mi történt? (nem kötelező)'}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {open.kind === 'symptom' && (
              <p className="small quick-links">
                <Link to={`/elemzes?eredmeny=${encodeURIComponent(`event:${eventKey(open.name)}`)}`} onClick={close}>
                  Mi jár együtt vele? ›
                </Link>
                <button type="button" className="link-btn muted" onClick={() => void removeSymptom(open.name)}>
                  Levétel a listáról
                </button>
              </p>
            )}
          </>
        )}
      </Modal>
    </section>
  );
}
