import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useDate } from '../../app/DateContext';
import { getDb } from '../../db/db';
import type { HealthDaily, JournalEntry, JournalMetric, Tag } from '../../db/types';
import { addDays } from '../../lib/day';
import { formatDayLong, formatNumber } from '../../lib/format';
import { useSetting } from '../../ui/hooks';
import { ALL_HEALTH_FIELDS, formatHealthValue, HEALTH_FIELDS, type HealthField } from '../health/fields';
import { EventsTab } from './EventsTab';
import { trendSeries } from './trend';

type Tab = 'bejegyzesek' | 'esemenyek' | 'trendek' | 'egeszseg';

function useJournalData() {
  return useLiveQuery(async () => {
    const db = getDb();
    const [entries, metrics, tags, health] = await Promise.all([
      db.journalEntries.toArray(),
      db.journalMetrics.orderBy('order').toArray(),
      db.tags.toArray(),
      db.healthDaily.toArray(),
    ]);
    return {
      entries: entries.filter((e) => !e.deletedAt),
      metrics: metrics.filter((m) => !m.deletedAt),
      tags: tags.filter((t) => !t.deletedAt),
      health: health.filter((h) => !h.deletedAt).sort((a, b) => b.date.localeCompare(a.date)),
    };
  });
}

export function JournalPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('nezet') as Tab) ?? 'bejegyzesek';
  const data = useJournalData();
  return (
    <div className="page">
      <div className="page-header">
        <h1>Napló</h1>
      </div>
      <div className="segmented journal-tabs" role="tablist" aria-label="Napló nézetei">
        {(
          [
            ['bejegyzesek', 'Bejegyzések'],
            ['esemenyek', 'Események'],
            ['trendek', 'Trendek'],
            ['egeszseg', 'Egészség'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setParams({ nezet: k }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      {data && tab === 'bejegyzesek' && <EntryList entries={data.entries} metrics={data.metrics} tags={data.tags} />}
      {data && tab === 'esemenyek' && <EventsTab entries={data.entries} />}
      {data && tab === 'trendek' && <Trends entries={data.entries} metrics={data.metrics.filter((m) => !m.archivedAt)} />}
      {data && tab === 'egeszseg' && <HealthTable rows={data.health} />}
    </div>
  );
}

// ---- Bejegyzések ----

function EntryList({ entries, metrics, tags }: { entries: JournalEntry[]; metrics: JournalMetric[]; tags: Tag[] }) {
  const { setSelectedDate } = useDate();
  const navigate = useNavigate();
  const [tagFilter, setTagFilter] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(60);
  const tagById = new Map(tags.map((t) => [t.id, t]));
  const evMetrics = metrics.filter((m) => m.kind === 'evening' && !m.archivedAt);
  const moMetrics = metrics.filter((m) => m.kind === 'morning' && !m.archivedAt);

  const days = useMemo(() => {
    const byDate = new Map<string, { evening?: JournalEntry; morning?: JournalEntry }>();
    for (const e of entries) {
      const d = byDate.get(e.date) ?? {};
      d[e.kind] = e;
      byDate.set(e.date, d);
    }
    const q = query.trim().toLowerCase();
    return [...byDate.entries()]
      .filter(([, d]) => !tagFilter || d.evening?.tagIds.includes(tagFilter))
      .filter(([, d]) => !q || `${d.evening?.text ?? ''} ${d.morning?.text ?? ''} ${(d.evening?.events ?? []).map((ev) => ev.name).join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => b[0].localeCompare(a[0]));
  }, [entries, tagFilter, query]);

  const usedTags = [...new Set(entries.flatMap((e) => e.tagIds))].map((id) => tagById.get(id)).filter((t): t is Tag => !!t);

  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Keresés a szövegben" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Keresés a szövegben" />
        <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Szűrés címkére">
          <option value="">Minden címke</option>
          {usedTags
            .sort((a, b) => a.name.localeCompare(b.name, 'hu'))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
      </div>
      {days.length === 0 ? (
        <div className="card empty">{entries.length ? 'Nincs a szűrésnek megfelelő bejegyzés.' : 'Még nincs naplóbejegyzés. Este a Ma képernyőn megjelenik az esti napló.'}</div>
      ) : (
        <ul className="entry-list">
          {days.slice(0, limit).map(([date, d]) => (
            <li key={date}>
              <button
                className="card entry"
                onClick={() => {
                  setSelectedDate(date);
                  navigate('/naplo/esti');
                }}
              >
                <span className="entry-date">{formatDayLong(date)}</span>
                <span className="mini-bars" aria-label="Skálák">
                  {[...moMetrics, ...evMetrics].map((m) => {
                    const v = (m.kind === 'evening' ? d.evening : d.morning)?.ratings[m.id];
                    return (
                      <span key={m.id} className="mini-bar" title={`${m.name}: ${v ?? '–'}`} aria-label={`${m.name}: ${v ?? 'nincs'}`}>
                        <span className={`mini-bar-fill ${m.invert ? 'inv' : ''}`} style={{ height: v ? `${(v / m.max) * 100}%` : 0 }} />
                      </span>
                    );
                  })}
                </span>
                {!!d.evening?.tagIds.length && (
                  <span className="entry-tags">
                    {d.evening.tagIds.map((id) => tagById.get(id)?.name).filter(Boolean).join(' · ')}
                  </span>
                )}
                {!!d.evening?.events?.length && <span className="entry-tags">Esemény: {d.evening.events.map((ev) => ev.name).join(' · ')}</span>}
                {d.evening?.text && <span className="entry-text">{d.evening.text.split('\n')[0]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {days.length > limit && (
        <button className="btn" onClick={() => setLimit((l) => l + 60)}>
          Továbbiak
        </button>
      )}
    </>
  );
}

// ---- Trendek ----

function Trends({ entries, metrics }: { entries: JournalEntry[]; metrics: JournalMetric[] }) {
  const { today } = useDate();
  const [days, setDays] = useState(30);
  const from = addDays(today, -(days - 1));
  return (
    <>
      <div className="segmented" role="radiogroup" aria-label="Időszak">
        {[30, 90, 365].map((n) => (
          <button key={n} role="radio" aria-checked={days === n} className={days === n ? 'active' : ''} onClick={() => setDays(n)}>
            {n === 365 ? '1 év' : `${n} nap`}
          </button>
        ))}
      </div>
      <p className="muted small">Pontok: napi érték · vonal: 7 napos mozgóátlag. A hiányzó napok kimaradnak.</p>
      {metrics.map((m) => {
        const values = new Map<string, number>();
        for (const e of entries) if (e.kind === m.kind && e.ratings[m.id] !== undefined) values.set(e.date, e.ratings[m.id]);
        const series = trendSeries(values, from, today);
        const n = series.filter((p) => p.value !== null).length;
        return (
          <section key={m.id} className="card">
            <h2>
              {m.name} <span className="muted small">{m.kind === 'morning' ? 'reggel' : 'este'} · {n} nap{m.invert ? ' · nagyobb = rosszabb' : ''}</span>
            </h2>
            {n === 0 ? (
              <p className="muted small">Ebben az időszakban nincs adat.</p>
            ) : (
              <div className="chart" style={{ height: 160 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--muted)', fontSize: 11 }}
                      tickFormatter={(d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}.`}
                      minTickGap={24}
                    />
                    <YAxis domain={[m.min, m.max]} ticks={[1, 2, 3, 4, 5]} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={24} />
                    <Tooltip
                      contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }}
                      itemStyle={{ color: 'var(--text)' }}
                      labelFormatter={(d: string) => formatDayLong(d)}
                      formatter={(v: number, name: string) => [formatNumber(v), name === 'value' ? 'Napi érték' : '7 napos átlag']}
                    />
                    <Line dataKey="value" stroke="none" dot={{ r: 3, fill: 'var(--muted)', stroke: 'var(--surface)', strokeWidth: 1 }} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
                    <Line dataKey="avg7" stroke="var(--accent)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

// ---- Egészség ----

function HealthTable({ rows }: { rows: HealthDaily[] }) {
  const { today } = useDate();
  const enabled = useSetting<HealthField[]>('healthFields', ALL_HEALTH_FIELDS);
  const fields = HEALTH_FIELDS.filter((f) => enabled.includes(f.key));
  const [newDate, setNewDate] = useState(today);
  const navigate = useNavigate();
  return (
    <>
      <div className="filters">
        <input type="date" value={newDate} max={today} onChange={(e) => setNewDate(e.target.value)} aria-label="Nap" />
        <button className="btn btn-primary" onClick={() => newDate && navigate(`/naplo/egeszseg/${newDate}`)}>
          Adatok bevitele
        </button>
        <Link to="/beallitasok/csv-import" className="btn">
          CSV-import
        </Link>
      </div>
      {rows.length === 0 ? (
        <div className="card empty">Még nincs egészségadat. Reggel a check-in „Garmin-adatok” sorában, vagy itt bármelyik napra beviheted.</div>
      ) : (
        <div className="card table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Nap</th>
                {fields.map((f) => (
                  <th key={f.key} scope="col">
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 90).map((r) => (
                <tr key={r.date}>
                  <th scope="row">
                    <Link to={`/naplo/egeszseg/${r.date}`}>{formatDayLong(r.date).split(',')[0]}</Link>
                  </th>
                  {fields.map((f) => (
                    <td key={f.key} className="num">
                      {formatHealthValue(f, r[f.key]) || '–'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
