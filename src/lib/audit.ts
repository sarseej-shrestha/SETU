import type { Scenario, Statuses } from "../types";
import { analyze } from "./graph";
import type { optimize } from "./optimization";
export type Plan = ReturnType<typeof optimize>;
export const limit = 12,
  seed = 2026,
  runs = 500;
export function subsets(s: Scenario, status: Statuses) {
  const roads = s.roads.filter((r) => status[r.id] === "closed");
  if (roads.length > limit) return [];
  return Array.from({ length: 2 ** roads.length }, (_, mask) => {
    const after = { ...status };
    let cost = 0;
    const ids: string[] = [];
    roads.forEach((r, i) => {
      if (mask & (1 << i)) {
        ids.push(r.id);
        after[r.id] = "operational";
        cost += r.cost;
      }
    });
    const { score, servedPopulation, coverage } = analyze(s, after);
    return { ids, cost, score, servedPopulation, coverage };
  }).sort((a, b) => a.cost - b.cost || b.servedPopulation - a.servedPopulation);
}
export function frontier(points: ReturnType<typeof subsets>) {
  let max = -1;
  return points.filter((p) => {
    if (p.servedPopulation <= max) return false;
    max = p.servedPopulation;
    return true;
  });
}
export function stress(
  s: Scenario,
  status: Statuses,
  budget: number,
  plan: Plan,
) {
  let state = seed;
  const random = () =>
    (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const open = s.roads.filter(
    (r) => !status[r.id] || status[r.id] === "operational",
  );
  const samples = [[] as number[], [] as number[]];
  let wins = 0,
    ties = 0;
  for (let i = 0; i < runs; i++) {
    const next = { ...status };
    const extra = open[Math.floor(random() * (open.length + 1))];
    if (extra) next[extra.id] = "closed";
    const prices = new Map(
      s.roads.map((r) => [r.id, r.cost * (0.7 + random() * 0.6)]),
    );
    const outcomes = [plan.best, plan.baseline].map((p, index) => {
      let remaining = budget;
      const after = { ...next };
      for (const id of p.ids) {
        const cost = prices.get(id)!;
        if (cost <= remaining) {
          remaining -= cost;
          after[id] = "operational";
        }
      }
      const m = analyze(s, after);
      samples[index].push(m.coverage);
      return m.servedPopulation;
    });
    if (outcomes[0] > outcomes[1]) wins++;
    if (outcomes[0] === outcomes[1]) ties++;
  }
  return {
    wins,
    ties,
    stats: samples.map((xs) => ({
      min: Math.min(...xs),
      median: [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)],
      counts: Array.from(
        { length: 5 },
        (_, i) =>
          xs.filter((x) => Math.min(4, Math.floor(x / 20)) === i).length,
      ),
    })),
  };
}
export function failures(s: Scenario, status: Statuses) {
  const base = analyze(s, status);
  return s.roads
    .map((r) => {
      const after = analyze(s, { ...status, [r.id]: "closed" });
      return { ...r, lost: base.servedPopulation - after.servedPopulation };
    })
    .sort((a, b) => b.lost - a.lost);
}
