import { useMemo } from "react";
import type { Scenario, Statuses } from "../types";
import {
  subsets,
  frontier,
  stress,
  limit,
  seed,
  runs,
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
  const max = points.at(-1)?.cost || 1;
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
            viewBox="0 0 510 235"
            role="img"
            aria-label="Pareto frontier of cost and access. Square is SETU, amber triangle is severity-first."
          >
            {[0, 50, 100].map((t) => (
              <g key={t}>
                <path
                  stroke="var(--border-subtle)"
                  d={`M45 ${193 - 1.65 * t}H480`}
                />
                <text x="2" y={197 - 1.65 * t}>
                  {t}%
                </text>
              </g>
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
            {points.map((p, i) => (
              <circle
                key={i}
                cx={x(p.cost)}
                cy={y(p.servedPopulation)}
                r="4"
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
              d={`M${x(Math.min(max, budget))} 16V193`}
              stroke="var(--text-muted)"
              strokeDasharray="4 4"
            />
            <rect
              x={x(best.cost) - 8}
              y={y(best.metrics.servedPopulation) - 8}
              width="16"
              height="16"
              stroke="var(--accent)"
              strokeWidth="4"
              fill="none"
            />
            <path
              transform={`translate(${x(baseline.cost)},${y(baseline.metrics.servedPopulation)})`}
              d="M0 -9L9 8H-9Z"
              fill="var(--warning)"
            />
            <text x="45" y="220">
              $0
            </text>
            <text x="480" y="220" textAnchor="end">
              {money(max)}
            </text>
          </svg>
          <p>
            □ SETU {money(best.cost)} · {best.metrics.coverage}%　▲
            Severity-first {money(baseline.cost)} · {baseline.metrics.coverage}%
          </p>
          <p>
            {points.length} subsets across budgets · {curve.length} efficient
            outcomes in green. Dashed line marks the budget up to total repair
            cost. Overlapping points share outcomes.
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
        Seed {seed} · {runs} trials. Uniform draw among currently open links and
        “none” for one extra closure. Independent uniform ±30% costs. Both fixed
        plans face each draw and skip unaffordable repairs in listed order.
      </p>
      <p>
        <strong>
          SETU serves more residents in {((100 * sim.wins) / runs).toFixed(1)}%
        </strong>{" "}
        of trials ({sim.wins}/{runs}) · {((100 * sim.ties) / runs).toFixed(1)}%
        tied. Exercise frequencies only.
      </p>
      <div className="e-pair">
        {sim.stats.map((stat, i) => (
          <article key={i}>
            <b>{i ? "Severity-first" : "SETU"} · access after repairs</b>
            <p>
              Median {stat.median}% · worst sampled {stat.min}%
            </p>
            {stat.counts.map((n, j) => (
              <div className="distribution" key={j}>
                <span>
                  {20 * j}–{j === 4 ? 100 : 20 * j + 19}%
                </span>
                <progress max={runs} value={n} />
                {n}
              </div>
            ))}
          </article>
        ))}
      </div>
      <h3>Who regains access? · smallest first</h3>
      <p>
        Each fully served community earns the same bonus regardless of size.
        This does not guarantee universal access.
      </p>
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
