import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import type { CorrResult, Finding, GroupResult, Result } from '../../analysis/analyze';
import { TIER_LABELS } from '../../analysis/analyze';
import type { VariableDef } from '../../analysis/buildDailyTable';
import { lagLabel, outcomePhrase } from '../../analysis/sentences';
import { formatNumber } from '../../lib/format';

const nf = (x: number, d = 2) => new Intl.NumberFormat('hu-HU', { maximumFractionDigits: d }).format(x);
const pf = (p: number) => (p < 0.001 ? '< 0,001' : nf(p, 3));
const tierText = (r: Result) => (r.tier === 'none' ? 'nem találat' : TIER_LABELS[r.tier]);

/** Két csoport eloszlása egymás mellett: pontdiagram enyhe szórással, az átlag vonallal jelölve. */
function StripPlot({ r, a, o }: { r: GroupResult; a: VariableDef; o: VariableDef }) {
  const all = [...r.values1, ...r.values0];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const W = 320;
  const H = 180;
  const pad = { top: 12, bottom: 28, left: 36, right: 12 };
  const y = (v: number) => pad.top + (1 - (v - min) / span) * (H - pad.top - pad.bottom);
  const cols = [
    { label: `${a.avoid ? 'előfordult' : a.group === 'tag' ? 'címkével' : a.group === 'event' ? 'volt' : a.id === 'computed:weekend' ? 'hétvége' : 'megvolt'} (${r.n1})`, vals: r.values1, mean: r.mean1, x: 110, cls: 'strip-a' },
    { label: `nem (${r.n0})`, vals: r.values0, mean: r.mean0, x: 240, cls: 'strip-b' },
  ];
  // Determinisztikus szórás, hogy a pontok ne fedjék egymást.
  const jitter = (i: number) => ((i * 37) % 23) / 23 - 0.5;
  const ticks = [min, (min + max) / 2, max];
  return (
    <figure className="strip">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${o.label}: ${cols[0].label} átlag ${nf(r.mean1)}, ${cols[1].label} átlag ${nf(r.mean0)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={pad.left - 6} y={y(t) + 4} textAnchor="end" className="axis-text">
              {formatNumber(Math.round(t * 10) / 10)}
            </text>
          </g>
        ))}
        {cols.map((c) => (
          <g key={c.cls} className={c.cls}>
            {c.vals.map((v, i) => (
              <circle key={i} cx={c.x + jitter(i) * 56} cy={y(v) + jitter(i + 7) * 6} r={4} className="strip-dot">
                <title>{nf(v)}</title>
              </circle>
            ))}
            <line x1={c.x - 38} x2={c.x + 38} y1={y(c.mean)} y2={y(c.mean)} className="strip-mean" />
            <text x={c.x} y={H - 8} textAnchor="middle" className="axis-text">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="muted small">Pontok: egy-egy nap · vízszintes vonal: átlag ({nf(r.mean1)} vs. {nf(r.mean0)})</figcaption>
    </figure>
  );
}

function CorrPlot({ r, a, o }: { r: CorrResult; a: VariableDef; o: VariableDef }) {
  const data = r.points.map(([x, y]) => ({ x, y }));
  return (
    <figure className="chart" style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="var(--border)" />
          <XAxis type="number" dataKey="x" name={a.label} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={(v: number) => formatNumber(v)} domain={['auto', 'auto']} />
          <YAxis type="number" dataKey="y" name={o.label} tick={{ fill: 'var(--muted)', fontSize: 11 }} width={40} tickFormatter={(v: number) => formatNumber(v)} domain={['auto', 'auto']} />
          <Tooltip
            contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }}
            itemStyle={{ color: 'var(--text)' }}
            formatter={(v: number) => formatNumber(v)}
          />
          <Scatter data={data} fill="var(--accent)" fillOpacity={0.7} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
      <figcaption className="muted small">
        Vízszintesen: {a.label}
        {a.unit ? ` (${a.unit})` : ''} · függőlegesen: {o.label} {lagLabel(r.lag)}
      </figcaption>
    </figure>
  );
}

export function FindingDetail({ finding, vars }: { finding: Finding; vars: Map<string, VariableDef> }) {
  const r = finding.best;
  const a = vars.get(r.antecedent)!;
  const o = vars.get(r.outcome)!;
  return (
    <div className="finding-detail">
      {r.type === 'group' ? <StripPlot r={r} a={a} o={o} /> : <CorrPlot r={r} a={a} o={o} />}
      {r.type === 'corr' && r.terciles.length === 3 && (
        <>
          <h4>Harmadokra bontva</h4>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{a.label}</th>
                <th scope="col" className="num">
                  {o.label} átlaga
                </th>
                <th scope="col" className="num">
                  Nap
                </th>
              </tr>
            </thead>
            <tbody>
              {r.terciles.map((t, i) => (
                <tr key={i}>
                  <td>
                    {formatNumber(t.from)} – {formatNumber(t.to)}
                    {a.unit ? ` ${a.unit}` : ''}
                  </td>
                  <td className="num">{nf(t.mean)}</td>
                  <td className="num">{t.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h4>Késleltetések</h4>
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Eredmény</th>
            <th scope="col" className="num">
              {r.type === 'group' ? 'Különbség' : 'r'}
            </th>
            <th scope="col" className="num">
              {r.type === 'group' ? 'd' : 'Nap'}
            </th>
            <th scope="col" className="num">
              Korr. p
            </th>
            <th scope="col">Besorolás</th>
          </tr>
        </thead>
        <tbody>
          {finding.lags.map((l) => (
            <tr key={l.key} className={l.key === r.key ? 'is-best' : ''}>
              <td>{lagLabel(l.lag)}</td>
              <td className="num">{l.type === 'group' ? `${l.diff > 0 ? '+' : ''}${nf(l.diff)} (${l.n1}/${l.n0} nap)` : nf(l.r)}</td>
              <td className="num">{l.type === 'group' ? nf(l.d) : l.n}</td>
              <td className="num">{pf(l.q)}</td>
              <td>{tierText(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.type === 'group' && (
        <>
          <h4>Hétköznap és hétvége</h4>
          <table className="data-table">
            <tbody>
              {(
                [
                  ['Hétköznap', r.weekday],
                  ['Hétvége', r.weekend],
                ] as const
              ).map(([label, s]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="num">{s.diff === null ? 'kevés adat' : `${s.diff > 0 ? '+' : ''}${nf(s.diff)}`}</td>
                  <td className="num muted">
                    {s.n1} vs. {s.n0} nap
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.weekendWarning && <p className="muted small">A két bontás iránya eltér, vagy az egyikben kevés az adat, ezért a hétvége torzíthatja az eredményt.</p>}
        </>
      )}
      <p className="muted small">
        {outcomePhrase(o).replace(/^./, (c) => c.toUpperCase())} {lagLabel(r.lag)} mérve. Hatásméret: {r.type === 'group' ? `d = ${nf(r.d)}` : `r = ${nf(r.r)}`}, p = {pf(r.p)}, a sok összevetés miatt korrigálva {pf(r.q)}.
      </p>
    </div>
  );
}
