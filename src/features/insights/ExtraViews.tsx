// Elemzés: kulcsszavak, havi/éves visszatekintés, napközbeni energiagörbe.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { DEFAULT_THRESHOLDS, type Thresholds } from '../../analysis/analyze';
import { dayScoreOf, type DailyTable, type VariableDef } from '../../analysis/buildDailyTable';
import { keywordStats } from '../../analysis/keywords';
import { buildReview, monthPeriod, previousPeriod, yearPeriod } from '../../analysis/review';
import { resultSentence } from '../../analysis/sentences';
import { getDb } from '../../db/db';
import { parseHHmm } from '../../lib/day';
import { formatNumber } from '../../lib/format';
import { useSetting } from '../../ui/hooks';
import { FindingDetail } from './FindingDetail';

// ---- Kulcsszavak ----

export function KeywordsView() {
  const scoreIds = useSetting<string[]>('dayScoreMetrics', []);
  const offs = useSetting<Record<string, string>>('dayOffs', {});
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [entries, metrics] = await Promise.all([db.journalEntries.toArray(), db.journalMetrics.toArray()]);
    return { entries: entries.filter((e) => !e.deletedAt), metrics: metrics.filter((m) => !m.deletedAt) };
  });
  const result = useMemo(() => {
    if (!data) return null;
    const live = data.metrics.filter((m) => !m.archivedAt);
    const chosen = live.filter((m) => scoreIds.includes(m.id));
    const fallback = live.find((m) => m.kind === 'evening' && /hangulat/i.test(m.name)) ?? live.find((m) => m.kind === 'evening');
    const metrics = chosen.length ? chosen : fallback ? [fallback] : [];
    const byKey = new Map(data.entries.map((e) => [`${e.date}|${e.kind}`, e]));
    const texts = new Map<string, string>();
    const scores = new Map<string, number>();
    for (const e of data.entries) {
      if (offs[e.date]) continue;
      if (e.text.trim()) texts.set(e.date, [texts.get(e.date), e.text].filter(Boolean).join(' '));
      const s = dayScoreOf(metrics, (m) => byKey.get(`${e.date}|${m.kind}`)?.ratings[m.id]);
      if (s !== null) scores.set(e.date, s);
    }
    return { ...keywordStats(texts, scores), basis: chosen.length ? 'a saját napi pontszámod' : (fallback?.name.toLowerCase() ?? null) };
  }, [data, scoreIds, offs]);

  if (!result) return null;
  if (!result.basis) return <div className="card empty">Ehhez legalább egy esti naplóskála kell.</div>;
  if (!result.goodWords.length && !result.badWords.length) {
    return (
      <div className="card empty">
        Még kevés a szöveges bejegyzés ({result.textDays} nap). Pár hét esti jegyzet után itt látod, mely szavak járnak együtt a jó és a rossz napjaiddal.
      </div>
    );
  }
  const list = (items: typeof result.goodWords, tone: 'good' | 'bad') => (
    <ul className="keyword-list">
      {items.map((k) => (
        <li key={k.word} className={`keyword ${tone}`}>
          <span className="keyword-word">{k.word}</span>
          <span className="muted small num">
            {tone === 'good' ? `${k.good}/${result.goodDays}` : `${k.bad}/${result.badDays}`} nap
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <p className="muted small">
        Az alap: {result.basis}. Jó nap a felső, rossz nap az alsó harmad ({result.goodDays} és {result.badDays} nap a {result.textDays} szöveges napból). Egy szó naponta egyszer számít.
      </p>
      <section className="card">
        <h2>Gyakoribb a jó napokon</h2>
        {result.goodWords.length ? list(result.goodWords, 'good') : <p className="muted">Nincs kiugró szó.</p>}
      </section>
      <section className="card">
        <h2>Gyakoribb a rossz napokon</h2>
        {result.badWords.length ? list(result.badWords, 'bad') : <p className="muted">Nincs kiugró szó.</p>}
      </section>
    </>
  );
}

// ---- Visszatekintés ----

function fmt(def: VariableDef, v: number | null): string {
  if (v === null) return '–';
  if (def.kind === 'binary') return `${Math.round(v * 100)}%`;
  return `${formatNumber(Math.round(v * 10) / 10)}${def.unit ? ` ${def.unit}` : ''}`;
}

export function ReviewView({ table }: { table: DailyTable }) {
  const thresholds = useSetting<Thresholds>('analysisThresholds', DEFAULT_THRESHOLDS);
  const last = table.dates[table.dates.length - 1] ?? new Date().toISOString().slice(0, 10);
  const [kind, setKind] = useState<'month' | 'year'>('month');
  const [ym, setYm] = useState(last.slice(0, 7));
  const [year, setYear] = useState(Number(last.slice(0, 4)));
  const cur = kind === 'month' ? monthPeriod(ym) : yearPeriod(year);
  const prev = previousPeriod(cur, kind);
  const review = useMemo(() => buildReview(table, cur, prev, { ...DEFAULT_THRESHOLDS, ...thresholds }), [table, cur.from, prev.from, thresholds]); // eslint-disable-line react-hooks/exhaustive-deps
  const vars = useMemo(() => new Map(table.variables.map((v) => [v.id, v])), [table]);
  const months = [...new Set(table.dates.map((d) => d.slice(0, 7)))].reverse();
  const years = [...new Set(table.dates.map((d) => Number(d.slice(0, 4))))].reverse();

  const rows = (items: typeof review.outcomes) => (
    <div className="table-scroll">
      <table className="data-table review-table">
        <thead>
          <tr>
            <th scope="col"></th>
            <th scope="col" className="num">
              {cur.label}
            </th>
            <th scope="col" className="num">
              {prev.label}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.def.id}>
              <th scope="row">{r.def.label}</th>
              <td className="num">
                {fmt(r.def, r.cur)}
                {r.better !== null && (
                  <span className={`delta ${r.better ? 'up' : 'down'}`} aria-label={r.better ? 'javult' : 'romlott'}>
                    {r.better ? '▲' : '▼'}
                  </span>
                )}
              </td>
              <td className="num muted">{fmt(r.def, r.prev)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="row">
        <div className="segmented" role="radiogroup" aria-label="Visszatekintés időszaka">
          {(
            [
              ['month', 'Havi'],
              ['year', 'Éves'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>
              {l}
            </button>
          ))}
        </div>
        {kind === 'month' ? (
          <select value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Hónap">
            {months.map((m) => (
              <option key={m} value={m}>
                {monthPeriod(m).label}
              </option>
            ))}
          </select>
        ) : (
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Év">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="muted small">
        {review.dataDays} nap adattal. A ▲ a jó irányú változást jelzi (pl. kevesebb stressz is ▲), az előző {kind === 'month' ? 'hónaphoz' : 'évhez'} képest.
      </p>
      <section className="card">
        <h2>Legerősebb új összefüggés</h2>
        {review.newFinding ? (
          <>
            <p>{resultSentence(review.newFinding.best, vars)}</p>
            <details>
              <summary className="small">Részletek</summary>
              <FindingDetail finding={review.newFinding} vars={vars} />
            </details>
          </>
        ) : (
          <p className="muted">Ebben az időszakban nem jelent meg új összefüggés{review.topFinding ? '; a legerősebb továbbra is: ' + resultSentence(review.topFinding.best, vars, false) : ''}.</p>
        )}
      </section>
      {review.outcomes.length > 0 && (
        <section className="card">
          <h2>Állapot és egészség</h2>
          {rows(review.outcomes)}
        </section>
      )}
      {review.habits.length > 0 && (
        <section className="card">
          <h2>Szokások</h2>
          {rows(review.habits)}
        </section>
      )}
    </>
  );
}

// ---- Napközbeni energiagörbe ----

const BUCKETS = Array.from({ length: 9 }, (_, i) => 6 + i * 2); // 6–8, 8–10, … 22–24

export function EnergyCurve() {
  const offs = useSetting<Record<string, string>>('dayOffs', {});
  const checks = useLiveQuery(async () => (await getDb().journalEntries.toArray()).filter((e) => !e.deletedAt && !offs[e.date]).flatMap((e) => e.energyChecks ?? []), [JSON.stringify(offs)]);
  if (!checks || checks.length < 5) {
    return (
      <section className="card">
        <h2>Napi energiagörbe</h2>
        <p className="muted small">A Ma oldalon az „Energia most” gombokkal napi 2–3 koppintással rögzítheted az energiádat. Pár nap után itt látod, mikor vagy a legfrissebb.</p>
      </section>
    );
  }
  const rows = BUCKETS.map((h) => {
    const vals = checks.filter((c) => {
      const m = parseHHmm(c.time);
      return m !== null && m >= h * 60 && m < (h + 2) * 60;
    });
    return { h, n: vals.length, avg: vals.length ? vals.reduce((s, c) => s + c.value, 0) / vals.length : null };
  });
  const best = rows.filter((r) => r.n >= 2 && r.avg !== null).sort((a, b) => b.avg! - a.avg!)[0];
  return (
    <section className="card">
      <h2>Napi energiagörbe</h2>
      <div className="energy-curve" role="img" aria-label="Átlagos energia kétórás sávonként">
        {rows.map((r) => (
          <div key={r.h} className="ec-col" title={r.avg === null ? 'nincs mérés' : `${r.h}–${r.h + 2} óra: ${formatNumber(Math.round(r.avg * 10) / 10)} (${r.n} mérés)`}>
            <div className="ec-bar-wrap">{r.avg !== null && <div className={`ec-bar ${best && best.h === r.h ? 'best' : ''}`} style={{ height: `${(r.avg / 5) * 100}%` }} />}</div>
            <span className="ec-label">{r.h}</span>
          </div>
        ))}
      </div>
      <p className="muted small">
        {checks.length} mérés. {best ? `A legmagasabb átlag ${best.h}–${best.h + 2} óra között (${formatNumber(Math.round(best.avg! * 10) / 10)}): ide érdemes tenni a nehéz gyakorlást vagy munkát.` : ''}
      </p>
      <table className="sr-only">
        <tbody>
          {rows.map((r) => (
            <tr key={r.h}>
              <td>
                {r.h}–{r.h + 2}
              </td>
              <td>{r.avg === null ? '–' : formatNumber(Math.round(r.avg * 10) / 10)}</td>
              <td>{r.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
