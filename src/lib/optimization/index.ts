import type { Scenario, Statuses } from "../../types";
import { analyze } from "../graph";
export function optimize(s: Scenario, status: Statuses, budget: number) {
  const candidates = s.roads.filter((r) => status[r.id] === "closed");
  const base = analyze(s, status);
  const limit = Number.isFinite(budget) ? Math.max(0, budget) : 0;
  function evaluate(ids: string[]) {
    const next = { ...status };
    ids.forEach((id) => (next[id] = "operational"));
    const metrics = analyze(s, next);
    return {
      ids,
      cost: ids.reduce(
        (a, id) => a + s.roads.find((r) => r.id === id)!.cost,
        0,
      ),
      metrics,
      benefit: metrics.score - base.score,
      reconnected: metrics.served - base.served,
    };
  }
  let best = evaluate([]),
    evaluated = 0;
  // Exact enumeration, with pruning only when positive costs exceed budget.
  function search(i: number, ids: string[], cost: number) {
    if (cost > limit) return;
    if (i === candidates.length) {
      evaluated++;
      const p = evaluate(ids);
      if (
        p.benefit > best.benefit ||
        (p.benefit === best.benefit && p.cost < best.cost)
      )
        best = p;
      return;
    }
    search(i + 1, ids, cost);
    search(i + 1, [...ids, candidates[i].id], cost + candidates[i].cost);
  }
  search(0, [], 0);
  let spent = 0;
  const greedy: string[] = [];
  for (const r of [...candidates].sort(
    (a, b) => b.damage - a.damage || a.id.localeCompare(b.id),
  )) {
    if (spent + r.cost <= limit) {
      greedy.push(r.id);
      spent += r.cost;
    }
  }
  return {
    best,
    baseline: evaluate(greedy),
    base,
    evaluated,
    candidates: candidates.map((r) => ({ ...r, ...evaluate([r.id]) })),
  };
}
