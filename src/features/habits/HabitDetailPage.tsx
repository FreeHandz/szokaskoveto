import { Link, useParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDate } from "../../app/DateContext";
import { PageHeader } from "../../app/PageHeader";
import { offSet, type DayOffs } from "../../db/dayOff";
import { formatDayLong } from "../../lib/format";
import { useSetting } from "../../ui/hooks";
import { HabitPatterns } from "./HabitPatterns";
import { Heatmap } from "./Heatmap";
import {
  completionRate,
  computeStreaks,
  describeSchedule,
  formatAmount,
  habitStartDate,
  milestones,
  TIME_OF_DAY_LABELS,
  weeklyAverages,
} from "./logic";
import { useHabitHistory } from "./useHabitData";

export function HabitDetailPage() {
  const { id } = useParams();
  const { today } = useDate();
  const data = useHabitHistory(id);
  const offs = useSetting<DayOffs>("dayOffs", {});
  if (data === undefined) return null;
  if (data === null)
    return <p className="card empty">A szokás nem található.</p>;
  const { habit, values, notes, entries } = data;
  const off = offSet(offs);
  const ms = milestones(habit, values);
  const start = habitStartDate(habit, values);
  const streaks = computeStreaks(habit, values, today, start, off);
  const rates = [7, 30, 90].map((n) => ({
    n,
    r: completionRate(habit, values, today, start, n, off),
  }));
  const unitWord = streaks.unit === "week" ? "hét" : "nap";
  const isAmount = habit.type !== "binary";
  const chartUnit = habit.type === "duration" ? "perc" : (habit.unit ?? "");
  const weekly = isAmount
    ? weeklyAverages(values, today, start, 12).map((w) => ({
        label: `${Number(w.week.slice(5, 7))}.${Number(w.week.slice(8, 10))}.`,
        week: w.week,
        value:
          w.average === null
            ? null
            : habit.type === "duration"
              ? Math.round(w.average / 60)
              : w.average,
      }))
    : [];

  return (
    <div className="page">
      <PageHeader
        title={`${habit.icon ? `${habit.icon} ` : ""}${habit.name}`}
        back="/"
      />
      <p className="muted">
        {describeSchedule(habit)} ·{" "}
        {TIME_OF_DAY_LABELS[habit.timeOfDay].toLowerCase()}
        {habit.polarity === "avoid"
          ? " · kerülendő"
          : habit.polarity === "neutral"
            ? " · semleges"
            : ""}
        {habit.archivedAt ? " · archivált" : ""}
      </p>

      {habit.polarity !== "neutral" && (
        <section className="stat-row" aria-label="Sorozat">
          <div className="card stat">
            <span className="stat-label">
              {habit.polarity === "avoid" ? "Napja nem" : "Jelenlegi sorozat"}
            </span>
            <span className="stat-value">
              {streaks.current} <span className="stat-unit">{unitWord}</span>
            </span>
            {habit.polarity === "avoid" && (
              <span className="muted small">
                {streaks.lastOccurrence
                  ? `utoljára: ${formatDayLong(streaks.lastOccurrence)}`
                  : "még nem fordult elő"}
              </span>
            )}
          </div>
          <div className="card stat">
            <span className="stat-label">Leghosszabb</span>
            <span className="stat-value">
              {streaks.longest} <span className="stat-unit">{unitWord}</span>
            </span>
          </div>
        </section>
      )}

      {habit.why && <p className="why-quote">„{habit.why}”</p>}

      {habit.polarity === "build" && (
        <section className="card">
          <h2>Mennyit raktál bele</h2>
          <p className="milestone-total">
            <strong>{ms.days}</strong> nap
            {ms.hours !== null && (
              <>
                {" · "}
                <strong>
                  {formatAmount(Math.round(ms.hours * 10) / 10)}
                </strong>{" "}
                óra
              </>
            )}
          </p>
          {ms.reached.length > 0 && (
            <ul className="milestones" aria-label="Elért mérföldkövek">
              {ms.reached.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {ms.next && <p className="muted small">Következő: {ms.next}</p>}
        </section>
      )}

      <HabitPatterns habit={habit} entries={entries} />

      <section className="card">
        <h2>Az elmúlt 12 hónap</h2>
        <Heatmap
          habit={habit}
          values={values}
          notes={notes}
          today={today}
          start={start}
        />
      </section>

      <section className="card">
        <h2>
          {habit.polarity === "neutral" ? "Gyakoriság" : "Teljesítési arány"}
        </h2>
        <table className="counts">
          <tbody>
            {rates.map(({ n, r }) => (
              <tr key={n}>
                <td>Utolsó {n} nap</td>
                <td className="num">
                  {r ? `${Math.round(r.rate * 100)}%` : "–"}
                </td>
                <td className="num muted small">
                  {r
                    ? `${r.done} / ${r.total} ${habit.schedule.kind === "timesPerWeek" && habit.polarity === "build" ? "alkalom" : "nap"}`
                    : "nincs még adat"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {isAmount && (
        <section className="card">
          <h2>Heti átlag ({chartUnit || "érték"}/nap)</h2>
          <div className="chart" style={{ height: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekly}
                margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted)", fontSize: 11 }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted)", fontSize: 11 }}
                  width={44}
                  tickFormatter={(v: number) => formatAmount(v)}
                />
                <Tooltip
                  cursor={{ fill: "var(--surface-2)" }}
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--text)",
                  }}
                  itemStyle={{ color: "var(--text)" }}
                  separator=": "
                  labelFormatter={(_, p) =>
                    p?.[0]
                      ? `${formatDayLong(p[0].payload.week as string).split(",")[0]} hete`
                      : ""
                  }
                  formatter={(v: number) => [
                    `${formatAmount(v)} ${chartUnit}`,
                    "Napi átlag",
                  ]}
                />
                <Bar
                  dataKey="value"
                  fill={habit.color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="small">
            <summary>Táblázat</summary>
            <table className="counts">
              <tbody>
                {weekly.map((w) => (
                  <tr key={w.week}>
                    <td>{formatDayLong(w.week).split(",")[0]} hete</td>
                    <td className="num">
                      {w.value === null
                        ? "–"
                        : `${formatAmount(w.value)} ${chartUnit}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      )}

      <div className="row">
        <Link to={`/szokas/${habit.id}/szerkesztes`} className="btn">
          Szerkesztés
        </Link>
        <Link to={`/elemzes?elozmeny=${habit.id}`} className="btn btn-ghost">
          Mivel függ össze ez a szokás? →
        </Link>
      </div>
    </div>
  );
}
