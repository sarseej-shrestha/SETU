import { useMemo } from "react";
import type { Scenario, Statuses } from "../types";
import {
  subsets,
  frontier,
  stress,
  limit,
  seed,
  runs,
  failures,
  type Plan,
} from "../lib/audit";
type Props = {
  s: Scenario;
  status: Statuses;
  budget: number;
  plan: Plan;
  money: (v: number) => string;
};
export function Analysis({ s, status, budget, plan, money }: Props) {
  const points = useMemo(() => subsets(s, status), [s, status]);
  const sim = useMemo(
    () => stress(s, status, budget, plan),
    [s, status, budget, plan],
  );
  const critical = useMemo(
    () =>
      failures(s, status)
        .filter((item) => item.lost > 0)
        .slice(0, 5),
    [s, status],
  );
  const { best, baseline, base } = plan;
  const curve = frontier(points);
  const cheaper = points.filter(
    (p) =>
      p.cost < best.cost && p.servedPopulation >= best.metrics.servedPopulation,
  );
  const dom = curve.find(
    (p) =>
      p.cost < baseline.cost &&
      p.servedPopulation > baseline.metrics.servedPopulation,
  );
  const max =
    Math.ceil(Math.max(points.at(-1)?.cost ?? 0, budget, 1) / 200) * 200;
  const step = max <= 1000 ? 200 : Math.ceil(max / 1000) * 200;
  const x = (v: number) => 45 + (v / max) * 435,
    y = (v: number) => 193 - (165 * v) / base.population;

  const communities = [...base.communities].sort(
    (a, b) => a.population - b.population,
  );
  const access = (n: (typeof communities)[number]) =>
    n.hospital
      ? n.shelter
        ? "Both"
        : "Medical only"
      : n.shelter
        ? "Shelter only"
        : "Neither";
  const winPct = runs ? (100 * sim.wins) / runs : 0;
  const tiePct = runs ? (100 * sim.ties) / runs : 0;
  const topCount = Math.max(...sim.stats.flatMap((stat) => stat.counts), 1);
  return (
    <section className="evidence proof">
      <h2>Exact given inputs · synthetic repairs</h2>
      <p>
        Maximize Σ [residents × reachable services + 250 × both services
        reached], summed over communities. Cost ≤ {money(budget)}. Break score
        ties by lower cost.
      </p>
      <p>
        <strong>
          {plan.evaluated} affordable subsets ·{" "}
          {best.metrics.score.toLocaleString()} points
        </strong>{" "}
        ({best.benefit.toLocaleString()} gained). Every affordable combination
        was scored. Positive costs rule out over-budget branches. Lower and
        upper bounds coincide at {best.metrics.score.toLocaleString()}.
      </p>
      {points.length > 0 ? (
        <>
          <p>
            {cheaper.length
              ? cheaper.length +
                " cheaper subsets match or exceed full-service population. The objective also counts partial access."
              : "No cheaper subset reaches " +
                best.metrics.servedPopulation.toLocaleString() +
                " residents with both services."}
          </p>
          <h3>Cost vs. residents with both services</h3>
          <svg
            viewBox="0 0 510 260"
            role="img"
            aria-label="Pareto frontier of cost and access"
          >
            {[0, 5000, 10000, 15000].map((t) => (
              <g key={t}>
                <path stroke="rgba(255,255,255,.06)" d={`M45 ${y(t)}H480`} />
                <text
                  x="2"
                  y={y(t) + 4}
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="var(--mono)"
                >
                  {t.toLocaleString()}
                </text>
              </g>
            ))}
            {Array.from(
              { length: Math.floor(max / step) + 1 },
              (_, i) => i * step,
            ).map((t) => (
              <text
                key={t}
                x={x(t)}
                y="216"
                textAnchor="middle"
                className="axis-label"
              >
                {s.id === "nepal" ? (t * 0.14).toFixed(0) : t}
              </text>
            ))}
            <polyline
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              points={curve
                .flatMap((p, i) => [
                  x(p.cost) + "," + y(p.servedPopulation),
                  x(curve[i + 1]?.cost ?? max) + "," + y(p.servedPopulation),
                ])
                .join(" ")}
            />
            <text
              x="480"
              textAnchor="end"
              y={y(curve.at(-1)?.servedPopulation ?? 0) - 7}
              fill="var(--accent)"
              fontSize="11"
              fontFamily="var(--mono)"
              fontWeight="590"
            >
              SETU frontier
            </text>
            {points.map((p, i) => (
              <circle
                key={i}
                cx={x(p.cost)}
                cy={y(p.servedPopulation)}
                r="3.5"
                fill={
                  p.cost <= budget ? "var(--text-primary)" : "var(--border)"
                }
              >
                <title>
                  {money(p.cost)} · {p.coverage}% ·{" "}
                  {p.ids.join(", ") || "no repairs"}
                </title>
              </circle>
            ))}
            <path
              d={`M${x(budget)} 18V193`}
              stroke="var(--text-muted)"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            <text
              x={x(budget)}
              y="14"
              textAnchor={budget > max * 0.65 ? "end" : "start"}
              className="axis-label"
            >
              Budget {money(budget).split(" (")[0]}
            </text>
            <g>
              <path
                d={`M${x(baseline.cost) - 6} ${y(baseline.metrics.servedPopulation) - 6}L${x(baseline.cost) + 6} ${y(baseline.metrics.servedPopulation) + 6}M${x(baseline.cost) + 6} ${y(baseline.metrics.servedPopulation) - 6}L${x(baseline.cost) - 6} ${y(baseline.metrics.servedPopulation) + 6}`}
                stroke="var(--severity-first)"
                strokeWidth="1.5"
                strokeDasharray="6 3"
                strokeLinecap="round"
              />
            </g>
            <text
              x={x(baseline.cost) + 9}
              y={y(baseline.metrics.servedPopulation) + 4}
              fill="var(--severity-first)"
              fontSize="11"
              fontFamily="var(--mono)"
              fontWeight="590"
            >
              {dom ? "Severity-first · dominated" : "Severity-first"}
            </text>
            <text x="480" y="241" textAnchor="end" className="axis-label">
              Repair cost ·{" "}
              {s.id === "nepal" ? "NPR millions" : "USD thousands"}
            </text>
          </svg>
          <p className="mono">
            □ SETU {money(best.cost)} · {best.metrics.coverage}% access ·
            Severity-first {money(baseline.cost)} · {baseline.metrics.coverage}%
            access
          </p>
          <p>
            {points.length} subsets across budgets · {curve.length} efficient
            outcomes. Solid = SETU plan, dashed = severity-first. Dashed line
            marks the planning budget. Overlapping points share outcomes.
          </p>
          <p>
            {dom
              ? `Severity-first is strictly dominated. ${money(dom.cost)} reaches ${dom.coverage}% at lower cost and higher access.`
              : "No strictly cheaper, higher-access alternative to severity-first."}
          </p>
          <details>
            <summary>Inspect efficient subsets</summary>
            {curve.map((p) => (
              <p key={p.cost}>
                {money(p.cost)} · {p.coverage}% ·{" "}
                {s.roads
                  .filter((r) => p.ids.includes(r.id))
                  .map((r) => r.name)
                  .join(", ") || "No repair"}
              </p>
            ))}
          </details>
        </>
      ) : (
        <p>Frontier display limited to {limit} closed links.</p>
      )}
      <h3>Paired Monte Carlo · synthetic stress test</h3>
      <p>
        Seed {seed} · {runs} paired trials · one possible extra closure · ±30%
        costs.
      </p>
      <p className="mono">
        SETU serves more residents in {winPct.toFixed(1)}% of trials ({sim.wins}
        /{runs}) · {tiePct.toFixed(1)}% tied. Exercise frequencies only.
      </p>
      <div className="e-pair">
        {sim.stats.map((stat, i) => (
          <article key={i}>
            <b>{i ? "Severity-first" : "SETU"} · access after repairs</b>
            <p>
              Median {stat.median}% · worst sampled {stat.min}%
            </p>
            <div className="histogram">
              {stat.counts.map((n, j) => {
                const height = (n / topCount) * 72;
                return (
                  <div key={j} className="hist-bin">
                    <div
                      className={`hist-bar ${i ? "hist-gray" : "hist-blue"}`}
                      style={{ height: `${height}px` }}
                      data-empty={n === 0 ? "" : undefined}
                    ></div>
                    <span className="hist-count">{n}</span>
                    <span className="hist-interval">
                      {20 * j}–{j === 4 ? 100 : 20 * j + 19}%
                    </span>
                  </div>
                );
              })}
            </div>
          </article>
        ))}
      </div>
      <h3>Criticality · single-link loss</h3>
      {critical.length ? (
        <table>
          <thead>
            <tr>
              <th>Connection</th>
              <th>Residents losing dual access</th>
            </tr>
          </thead>
          <tbody>
            {critical.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td className="mono">{item.lost.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No additional dual-access loss in single-link trials.</p>
      )}
      <h3>Equity · access by community</h3>
      <div className="audit-scroll">
        <table>
          <thead>
            <tr>
              <th>Community</th>
              <th>Residents</th>
              <th>Before</th>
              <th>SETU</th>
              <th>Severity-first</th>
            </tr>
          </thead>
          <tbody>
            {communities.map((n) => (
              <tr key={n.id}>
                <td>{n.name}</td>
                <td>{n.population}</td>
                <td>{access(n)}</td>
                {[best, baseline].map((p, i) => (
                  <td key={i}>
                    {access(p.metrics.communities.find((c) => c.id === n.id)!)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
