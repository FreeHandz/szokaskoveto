import { isIOS, isStandalone } from '../../lib/platform';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../app/PageHeader';
import { GarminStatusInfo } from '../health/garminSync';
import { getDb } from '../../db/db';
import { disableAutoHabit, enableAutoHabit, setSleepTarget } from '../../db/habits';
import { createMetric, createTag, updateMetric, updateTag } from '../../db/journal';
import { setSetting } from '../../db/repo';
import type { JournalKind, JournalMetric, Tag } from '../../db/types';
import { useSetting } from '../../ui/hooks';
import { useToast } from '../../ui/Toast';
import { AUTO_HABITS, type AutoKind } from '../habits/auto';
import { ALL_HEALTH_FIELDS, HEALTH_FIELDS, type HealthField } from '../health/fields';
import { DEFAULT_EVENING_TIME, DEFAULT_MORNING_TIME } from '../journal/JournalPrompts';
import { groupTags, TAG_GROUP_ORDER } from '../journal/useJournal';
import { notificationsSupported } from '../journal/reminders';

const KIND_LABEL: Record<JournalKind, string> = { evening: 'Esti skálák', morning: 'Reggeli skálák' };
const MEANING_WARNING = 'Figyelem: ha egy skála jelentése megváltozik, a régi adatok nem lesznek összevethetők az újakkal. Elírás javítására használd; új jelentéshez inkább vegyél fel új skálát.';

export function JournalSettingsPage() {
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [metrics, tags, habits] = await Promise.all([db.journalMetrics.orderBy('order').toArray(), db.tags.toArray(), db.habits.toArray()]);
    return { metrics: metrics.filter((m) => !m.deletedAt), tags: tags.filter((t) => !t.deletedAt), habits: habits.filter((h) => !h.deletedAt && h.auto) };
  });
  if (!data) return null;
  return (
    <div className="page">
      <PageHeader title="Napló és egészségadatok" back="/beallitasok" />
      <MetricsSection metrics={data.metrics} />
      <TagsSection tags={data.tags} />
      <AutoHabitsSection habits={data.habits} />
      <HealthFieldsSection />
      <RemindersSection />
    </div>
  );
}

// ---- Skálák ----

function MetricsSection({ metrics }: { metrics: JournalMetric[] }) {
  const [adding, setAdding] = useState<JournalKind | null>(null);
  return (
    <section className="card">
      <h2>Skálák</h2>
      <p className="muted small">{MEANING_WARNING}</p>
      {(['evening', 'morning'] as const).map((kind) => {
        const active = metrics.filter((m) => m.kind === kind && !m.archivedAt);
        const archived = metrics.filter((m) => m.kind === kind && m.archivedAt);
        return (
          <div key={kind} className="settings-group">
            <h3>{KIND_LABEL[kind]}</h3>
            <ul className="list">
              {active.map((m, i) => (
                <MetricRow key={m.id} metric={m} prev={active[i - 1]} next={active[i + 1]} />
              ))}
            </ul>
            {archived.length > 0 && (
              <details>
                <summary className="muted small">Archivált ({archived.length})</summary>
                <ul className="list">
                  {archived.map((m) => (
                    <li key={m.id} className="list-row muted">
                      <span>{m.name}</span>
                      <button className="btn btn-small" onClick={() => updateMetric(m.id, { archivedAt: null })}>
                        Visszaállítás
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {adding === kind ? (
              <NewMetricForm kind={kind} onDone={() => setAdding(null)} />
            ) : (
              <button className="btn btn-small" onClick={() => setAdding(kind)}>
                + Új skála
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function MetricRow({ metric, prev, next }: { metric: JournalMetric; prev?: JournalMetric; next?: JournalMetric }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(metric);
  const toast = useToast();
  useEffect(() => setDraft(metric), [metric]);
  const swap = async (other: JournalMetric) => {
    await updateMetric(metric.id, { order: other.order });
    await updateMetric(other.id, { order: metric.order });
  };
  return (
    <li className="metric-row">
      <div className="list-row">
        <button className="link-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {metric.name}
          {metric.invert && <span className="badge">fordított</span>}
        </button>
        <span className="row-actions">
          <button className="icon-btn" disabled={!prev} onClick={() => prev && swap(prev)} aria-label={`${metric.name} feljebb`}>
            ↑
          </button>
          <button className="icon-btn" disabled={!next} onClick={() => next && swap(next)} aria-label={`${metric.name} lejjebb`}>
            ↓
          </button>
        </span>
      </div>
      {open && (
        <form
          className="metric-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!draft.name.trim()) return;
            await updateMetric(metric.id, { name: draft.name.trim(), lowLabel: draft.lowLabel.trim(), highLabel: draft.highLabel.trim(), invert: draft.invert });
            toast.show('Skála mentve.');
            setOpen(false);
          }}
        >
          <MetricFields draft={draft} onChange={setDraft} />
          <div className="row">
            <button className="btn btn-small btn-primary" type="submit">
              Mentés
            </button>
            <button
              className="btn btn-small"
              type="button"
              onClick={async () => {
                await updateMetric(metric.id, { archivedAt: new Date().toISOString() });
                toast.show(`${metric.name} archiválva. A régi értékek megmaradnak.`, { undo: () => updateMetric(metric.id, { archivedAt: null }) });
              }}
            >
              Archiválás
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

type MetricDraft = Pick<JournalMetric, 'name' | 'lowLabel' | 'highLabel' | 'invert'>;

function MetricFields<T extends MetricDraft>({ draft, onChange }: { draft: T; onChange: (d: T) => void }) {
  return (
    <>
      <label className="field-col">
        <span>Név</span>
        <input value={draft.name} maxLength={40} required onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      </label>
      <div className="row">
        <label className="field-col">
          <span>1 felirata</span>
          <input value={draft.lowLabel} maxLength={24} onChange={(e) => onChange({ ...draft, lowLabel: e.target.value })} />
        </label>
        <label className="field-col">
          <span>5 felirata</span>
          <input value={draft.highLabel} maxLength={24} onChange={(e) => onChange({ ...draft, highLabel: e.target.value })} />
        </label>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={draft.invert} onChange={(e) => onChange({ ...draft, invert: e.target.checked })} />
        <span>Fordított skála (a nagyobb érték rosszabb, pl. stressz)</span>
      </label>
    </>
  );
}

function NewMetricForm({ kind, onDone }: { kind: JournalKind; onDone: () => void }) {
  const [draft, setDraft] = useState<MetricDraft>({ name: '', lowLabel: 'nagyon rossz', highLabel: 'nagyon jó', invert: false });
  return (
    <form
      className="metric-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!draft.name.trim()) return;
        await createMetric({ ...draft, name: draft.name.trim(), kind });
        onDone();
      }}
    >
      <MetricFields draft={draft} onChange={setDraft} />
      <div className="row">
        <button className="btn btn-small btn-primary" type="submit">
          Felvétel
        </button>
        <button className="btn btn-small btn-ghost" type="button" onClick={onDone}>
          Mégse
        </button>
      </div>
    </form>
  );
}

// ---- Címkék ----

function TagsSection({ tags }: { tags: Tag[] }) {
  const active = tags.filter((t) => !t.archivedAt);
  const archived = tags.filter((t) => t.archivedAt);
  const [name, setName] = useState('');
  const [group, setGroup] = useState(TAG_GROUP_ORDER[0]);
  const groups = [...new Set([...TAG_GROUP_ORDER, ...tags.map((t) => t.group)])];
  return (
    <section className="card">
      <h2>Címkék</h2>
      {groupTags(active).map(([g, ts]) => (
        <div key={g} className="settings-group">
          <h3>{g}</h3>
          <ul className="list">
            {ts.map((t) => (
              <TagRow key={t.id} tag={t} groups={groups} />
            ))}
          </ul>
        </div>
      ))}
      {archived.length > 0 && (
        <details>
          <summary className="muted small">Archivált ({archived.length})</summary>
          <ul className="list">
            {archived.map((t) => (
              <li key={t.id} className="list-row muted">
                <span>{t.name}</span>
                <button className="btn btn-small" onClick={() => updateTag(t.id, { archivedAt: null })}>
                  Visszaállítás
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <form
        className="tag-add"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          await createTag(name, group);
          setName('');
        }}
      >
        <input value={name} maxLength={30} placeholder="Új címke" aria-label="Új címke neve" onChange={(e) => setName(e.target.value)} />
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Csoport">
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button className="btn btn-small btn-primary" type="submit">
          Hozzáadás
        </button>
      </form>
    </section>
  );
}

function TagRow({ tag, groups }: { tag: Tag; groups: string[] }) {
  const [name, setName] = useState(tag.name);
  const toast = useToast();
  useEffect(() => setName(tag.name), [tag.name]);
  return (
    <li className="list-row tag-row">
      <input
        value={name}
        maxLength={30}
        aria-label={`${tag.name} átnevezése`}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name.trim() !== tag.name && updateTag(tag.id, { name: name.trim() })}
      />
      <select value={tag.group} onChange={(e) => updateTag(tag.id, { group: e.target.value })} aria-label={`${tag.name} csoportja`}>
        {groups.map((g) => (
          <option key={g}>{g}</option>
        ))}
      </select>
      <button
        className="btn btn-small btn-ghost"
        onClick={async () => {
          await updateTag(tag.id, { archivedAt: new Date().toISOString() });
          toast.show(`${tag.name} archiválva.`, { undo: () => updateTag(tag.id, { archivedAt: null }) });
        }}
      >
        Archiválás
      </button>
    </li>
  );
}

// ---- Automatikus szokások ----

function AutoHabitsSection({ habits }: { habits: { auto?: string | null; archivedAt: string | null; target: number | null }[] }) {
  const sleep = habits.find((h) => h.auto === 'sleepAtLeast');
  const [hours, setHours] = useState(String((sleep?.target ?? 420) / 60).replace('.', ','));
  useEffect(() => setHours(String((sleep?.target ?? 420) / 60).replace('.', ',')), [sleep?.target]);
  return (
    <section className="card">
      <h2>Automatikusan számolt szokások</h2>
      <p className="muted small">
        Ezeket nem kell bejelölni: az app a Garmin-adatokból, ha nincsenek, a reggeli check-in időpontjaiból számolja. A Ma listán a szokások között jelennek meg.
      </p>
      <ul className="list">
        {(Object.keys(AUTO_HABITS) as AutoKind[]).map((kind) => {
          const on = habits.some((h) => h.auto === kind && !h.archivedAt);
          return (
            <li key={kind} className="list-row">
              <label className="check-row">
                <input type="checkbox" checked={on} onChange={(e) => (e.target.checked ? enableAutoHabit(kind) : disableAutoHabit(kind))} />
                <span>
                  <strong>
                    {AUTO_HABITS[kind].icon} {kind === 'sleepAtLeast' ? 'Alvás legalább X óra' : AUTO_HABITS[kind].name}
                  </strong>
                  <span className="muted small block">{AUTO_HABITS[kind].description}</span>
                </span>
              </label>
              {kind === 'sleepAtLeast' && on && (
                <label className="field inline">
                  <input
                    className="narrow"
                    inputMode="decimal"
                    value={hours}
                    aria-label="Alvás célja órában"
                    onChange={(e) => setHours(e.target.value)}
                    onBlur={() => {
                      const h = Number(hours.replace(',', '.'));
                      if (h >= 3 && h <= 12) void setSleepTarget(Math.round(h * 60));
                      else setHours(String((sleep?.target ?? 420) / 60).replace('.', ','));
                    }}
                  />
                  <span>óra</span>
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---- Egészségmezők ----

function HealthFieldsSection() {
  const enabled = useSetting<HealthField[]>('healthFields', ALL_HEALTH_FIELDS);
  return (
    <section className="card">
      <h2>Egészség- (Garmin-) mezők</h2>
      <p className="muted small">A kikapcsolt mezők nem jelennek meg a bevitelnél. A már bevitt értékek megmaradnak.</p>
      <div className="check-grid">
        {HEALTH_FIELDS.map((f) => (
          <label key={f.key} className="check-row">
            <input
              type="checkbox"
              checked={enabled.includes(f.key)}
              onChange={(e) => setSetting('healthFields', e.target.checked ? ALL_HEALTH_FIELDS.filter((k) => k === f.key || enabled.includes(k)) : enabled.filter((k) => k !== f.key))}
            />
            <span>{f.label}</span>
          </label>
        ))}
      </div>
      <div className="row">
        <Link to="/beallitasok/csv-import" className="btn">
          CSV-import…
        </Link>
      </div>
      <h3>Automatikus Garmin-szinkron (garmin/ mappa)</h3>
      <GarminStatusInfo />
    </section>
  );
}

// ---- Emlékeztetők ----

export function RemindersSection({ embedded = false }: { embedded?: boolean }) {
  const evening = useSetting('eveningReminder', DEFAULT_EVENING_TIME);
  const morning = useSetting('morningReminder', DEFAULT_MORNING_TIME);
  const notify = useSetting('notificationsEnabled', false);
  const toast = useToast();
  const body = (
    <>
      <p className="muted small">Az esti napló kártyája ettől az időponttól jelenik meg a Ma képernyőn. A reggeli check-in a nap határától délig látszik.</p>
      <div className="row">
        <label className="field-col">
          <span>Esti napló</span>
          <input type="time" value={evening} onChange={(e) => e.target.value && setSetting('eveningReminder', e.target.value)} />
        </label>
        <label className="field-col">
          <span>Reggeli check-in</span>
          <input type="time" value={morning} onChange={(e) => e.target.value && setSetting('morningReminder', e.target.value)} />
        </label>
      </div>
      {notificationsSupported() ? (
        <label className="check-row">
          <input
            type="checkbox"
            checked={notify}
            onChange={async (e) => {
              if (!e.target.checked) return setSetting('notificationsEnabled', false);
              const perm = await Notification.requestPermission();
              if (perm === 'granted') await setSetting('notificationsEnabled', true);
              else toast.show('A böngésző nem engedélyezte az értesítéseket.', { tone: 'error' });
            }}
          />
          <span>Böngészőértesítés a beállított időpontokban (csak amíg az app nyitva van)</span>
        </label>
      ) : (
        <p className="muted small">
          {isIOS() && !isStandalone()
            ? 'iPhone-on az értesítéshez tedd ki az appot a főképernyőre (Safari → Megosztás → Hozzáadás a Főképernyőhöz), és onnan nyisd meg.'
            : 'Ez a böngésző nem támogatja az értesítéseket.'}
        </p>
      )}
    </>
  );
  if (embedded) return body;
  return (
    <section className="card">
      <h2>Emlékeztetők</h2>
      {body}
    </section>
  );
}
