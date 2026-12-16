import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TIER_LABELS, type Finding } from "../../analysis/analyze";
import type { DailyTable, VariableDef } from "../../analysis/buildDailyTable";
import { resultSentence } from "../../analysis/sentences";
import { useAnalysis } from "../../analysis/useAnalysis";
import { downloadText } from "../../backup/export";
import { formatDayLong, formatNumber } from "../../lib/format";
import { trendSeries } from "../journal/trend";
import { EnergyCurve, KeywordsView, ReviewView } from "./ExtraViews";
import { FindingDetail } from "./FindingDetail";

type Tab = "talalatok" | "trendek" | "szavak" | "visszatekintes" | "tablazat";
const PERIODS: Array<[number | null, string]> = [
  [30, "30 nap"],
  [90, "90 nap"],
  [null, "Minden"],
];

export function InsightsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("nezet") as Tab) ?? "talalatok";
  const [period, setPeriod] = useState<number | null>(null);
  const { state, loading, error } = useAnalysis(period);
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <div className="page-header">
        <h1>Elemzés</h1>
        {loading && <span className="muted small">számolás…</span>}
      </div>
      <div
        className="segmented tabs-scroll"
        role="tablist"
        aria-label="Elemzés nézetei"
      >
        {(
          [
            ["talalatok", "Találatok"],
            ["trendek", "Trendek"],
            ["szavak", "Szavak"],
            ["visszatekintes", "Visszatekintés"],
            ["tablazat", "Táblázat"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "active" : ""}
            onClick={() => setParam("nezet", k)}
          >
            {label}
          </button>
        ))}
      </div>
      {(tab === "talalatok" || tab === "trendek" || tab === "tablazat") && (
        <div className="segmented" role="radiogroup" aria-label="Időszak">
          {PERIODS.map(([p, label]) => (
            <button
              key={label}
              role="radio"
              aria-checked={period === p}
              className={period === p ? "active" : ""}
              onClick={() => setPeriod(p)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <div className="banner banner-red" role="alert">
          Az elemzés nem futott le: {error}
        </div>
      )}
      {state && state.output.dataDays < 30 && (
        <div className="banner banner-yellow">
          {state.output.dataDays} napnyi adatod van. Megbízható összefüggésekhez
          kb. 30–60 nap kell.
        </div>
      )}
      {state && tab === "talalatok" && (
        <Findings
          state={state}
          antecedent={params.get("elozmeny")}
          outcome={params.get("eredmeny")}
          setParam={setParam}
        />
      )}
      {state && tab === "trendek" && (
        <>
          <EnergyCurve />
          <Trends table={state.table} period={period} />
        </>
      )}
      {tab === "szavak" && <KeywordsView />}
      {state && tab === "visszatekintes" && <ReviewView table={state.table} />}
      {state && tab === "tablazat" && (
        <TableView table={state.table} period={period} />
      )}
      <p className="muted small disclaimer">
        Az együttjárás nem bizonyítja az ok-okozatot: lehet, hogy egy harmadik
        dolog áll mindkettő mögött. Az ok-okozat tesztelésére egy későbbi
        kísérlet mód szolgál majd.
      </p>
    </div>
  );
}

// ---- Találatok ----

function Findings({
  state,
  antecedent,
  outcome,
  setParam,
}: {
  state: NonNullable<ReturnType<typeof useAnalysis>["state"]>;
  antecedent: string | null;
  outcome: string | null;
  setParam: (k: string, v: string | null) => void;
}) {
  const { output } = state;
  const vars = useMemo(
    () => new Map(output.variables.map((v) => [v.id, v])),
    [output.variables],
  );
  const [open, setOpen] = useState<string | null>(null);
  // A szokás részletes nézetéből jövő link a szokás azonosítóját adja.
  const anteId =
    antecedent && !antecedent.includes(":")
      ? `habit:${antecedent}`
      : antecedent;
  const antecedents = output.variables.filter((v) => v.antecedent);
  const outcomes = output.variables.filter((v) => v.outcome);
  const list = output.findings.filter(
    (f) =>
      (!anteId || f.best.antecedent === anteId) &&
      (!outcome || f.best.outcome === outcome),
  );
  const tiers = (["strong", "medium", "watch"] as const).map(
    (t) => [t, list.filter((f) => f.best.tier === t)] as const,
  );
  const coverage = output.coverage.filter(
    (c) => c.missing > 0 && (!anteId || c.id === anteId),
  );

  return (
    <>
      <div className="filters">
        <select
          value={anteId ?? ""}
          onChange={(e) => setParam("elozmeny", e.target.value || null)}
          aria-label="Előzmény"
        >
          <option value="">Minden előzmény</option>
          {antecedents.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
        <select
          value={outcome ?? ""}
          onChange={(e) => setParam("eredmeny", e.target.value || null)}
          aria-label="Eredmény"
        >
          <option value="">Minden eredmény</option>
          {outcomes.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <div className="card empty">
          {output.all.length === 0
            ? "Még nincs elég adat az összevetéshez. Egy szokásnál mindkét csoportban (megvolt / nem volt) legalább 7 nap kell."
            : "Nincs a feltételeknek megfelelő összefüggés. A gyenge vagy kevés adaton alapuló különbségek nem jelennek meg találatként."}
        </div>
      ) : (
        tiers.map(
          ([tier, fs]) =>
            fs.length > 0 && (
              <section
                key={tier}
                className="finding-group"
                aria-label={TIER_LABELS[tier]}
              >
                <h2>
                  {TIER_LABELS[tier]}{" "}
                  <span className="muted small">{fs.length}</span>
                </h2>
                <ul className="finding-list">
                  {fs.map((f) => (
                    <FindingCard
                      key={f.best.key}
                      finding={f}
                      vars={vars}
                      open={open === f.best.key}
                      onToggle={() =>
                        setOpen(open === f.best.key ? null : f.best.key)
                      }
                    />
                  ))}
                </ul>
              </section>
            ),
        )
      )}
      {coverage.length > 0 && (
        <details className="card">
          <summary>
            Szokásonként mennyi adat hiányzik még ({coverage.length})
          </summary>
          <ul className="list">
            {coverage.map((c) => (
              <li key={c.id} className="list-row">
                <span>{c.label}</span>
                <span className="muted small">
                  megvolt: {c.n1} · nem: {c.n0} nap — még {c.missing} nap kell
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted small">
        {output.all.length} összevetés · {output.totalDays} nap ·{" "}
        {Math.round(state.ms)} ms
      </p>
    </>
  );
}

function FindingCard({
  finding,
  vars,
  open,
  onToggle,
}: {
  finding: Finding;
  vars: Map<string, VariableDef>;
  open: boolean;
  onToggle: () => void;
}) {
  const r = finding.best;
  return (
    <li className={`card finding tier-${r.tier}`}>
      <button className="finding-head" aria-expanded={open} onClick={onToggle}>
        <span className="finding-text">{resultSentence(r, vars, false)}</span>
        <span className="finding-badges">
          <span className={`badge tier-badge-${r.tier}`}>
            {r.tier !== "none" && TIER_LABELS[r.tier]}
          </span>
          {r.type === "group" && r.weekendWarning && (
            <span className="badge badge-warn">a hétvége torzíthatja</span>
          )}
        </span>
      </button>
      {open && <FindingDetail finding={finding} vars={vars} />}
    </li>
  );
}

// ---- Trendek ----

function sliceDates(table: DailyTable, period: number | null) {
  const start = period ? Math.max(0, table.dates.length - period) : 0;
  return { start, dates: table.dates.slice(start) };
}

function VariableChart({
  table,
  id,
  period,
}: {
  table: DailyTable;
  id: string;
  period: number | null;
}) {
  const v = table.variables.find((x) => x.id === id)!;
  const { start, dates } = sliceDates(table, period);
  const map = new Map<string, number>();
  table.values[id].forEach(
    (x, i) => x !== null && i >= start && map.set(table.dates[i], x),
  );
  const series = dates.length
    ? trendSeries(map, dates[0], dates[dates.length - 1], 2)
    : [];
  return (
    <section className="card">
      <h2>
        {v.label} <span className="muted small">{v.unit ?? ""}</span>
      </h2>
      <div className="chart" style={{ height: 180 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={series}
            margin={{ top: 6, right: 8, bottom: 0, left: 0 }}
            syncId="trend"
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
              tickFormatter={(d: string) =>
                `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}.`
              }
              minTickGap={24}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
              width={44}
              tickFormatter={(n: number) => formatNumber(n)}
              domain={["auto", "auto"]}
            />
            <Tooltip
              contentStyle={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--text)",
              }}
              itemStyle={{ color: "var(--text)" }}
              labelFormatter={(d: string) => formatDayLong(d)}
              formatter={(x: number, name: string) => [
                formatNumber(x),
                name === "value" ? "Napi érték" : "7 napos átlag",
              ]}
            />
            <Line
              dataKey="value"
              stroke="none"
              dot={{
                r: 2.5,
                fill: "var(--muted)",
                stroke: "var(--surface)",
                strokeWidth: 1,
              }}
              isAnimationActive={false}
            />
            <Line
              dataKey="avg7"
              stroke="var(--accent)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Trends({
  table,
  period,
}: {
  table: DailyTable;
  period: number | null;
}) {
  const options = table.variables.filter(
    (v) => v.id !== "computed:weekday" && v.id !== "computed:weekend",
  );
  const [a, setA] = useState(
    options.find((v) => v.group === "journal")?.id ?? options[0]?.id ?? "",
  );
  const [b, setB] = useState("");
  if (!options.length) return <div className="card empty">Még nincs adat.</div>;
  return (
    <>
      <div className="filters">
        <select
          value={a}
          onChange={(e) => setA(e.target.value)}
          aria-label="Első változó"
        >
          {options.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
        <select
          value={b}
          onChange={(e) => setB(e.target.value)}
          aria-label="Második változó"
        >
          <option value="">+ második változó</option>
          {options
            .filter((v) => v.id !== a)
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
        </select>
      </div>
      <p className="muted small">
        Pontok: napi érték · vonal: 7 napos mozgóátlag. Két változónál a
        diagramok egymás alatt, közös időtengellyel, saját skálával jelennek
        meg.
      </p>
      {a && <VariableChart table={table} id={a} period={period} />}
      {b && <VariableChart table={table} id={b} period={period} />}
    </>
  );
}

// ---- Napi táblázat ----

function TableView({
  table,
  period,
}: {
  table: DailyTable;
  period: number | null;
}) {
  const { start, dates } = sliceDates(table, period);
  const vars = table.variables.filter((v) => v.id !== "computed:weekday");
  const rows = dates.map((d, i) => ({ d, i: i + start })).reverse();
  const fmt = (x: number | null) => (x === null ? "" : formatNumber(x));
  const csv = () => {
    const esc = (s: string) =>
      /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    const lines = [["Nap", ...vars.map((v) => v.label)].map(esc).join(";")];
    for (const r of [...rows].reverse())
      lines.push(
        [r.d, ...vars.map((v) => fmt(table.values[v.id][r.i]))]
          .map(esc)
          .join(";"),
      );
    downloadText(
      `napi-tablazat-${dates[dates.length - 1] ?? ""}.csv`,
      "﻿" + lines.join("\n"),
      "text/csv",
    );
  };
  return (
    <>
      <div className="row">
        <button className="btn btn-small" onClick={csv}>
          CSV letöltése
        </button>
        <span className="muted small">
          Üres cella = hiányzó adat (nem nulla).
        </span>
      </div>
      <div className="card table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Nap</th>
              {vars.map((v) => (
                <th key={v.id} scope="col" className="num">
                  {v.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 120).map((r) => (
              <tr key={r.d}>
                <th scope="row">{formatDayLong(r.d).split(",")[0]}</th>
                {vars.map((v) => (
                  <td key={v.id} className="num">
                    {fmt(table.values[v.id][r.i]) || (
                      <span className="muted">–</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 120 && (
        <p className="muted small">
          A táblázat az utolsó 120 napot mutatja; a CSV-ben minden nap benne
          van.
        </p>
      )}
    </>
  );
}
