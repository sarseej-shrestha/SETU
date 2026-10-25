import type { Scenario, Statuses } from "../../types";
export function buildGraph(s: Scenario, status: Statuses, optimistic = false) {
  const graph = new Map(
    s.nodes.map((n) => [
      n.id,
      [] as { to: string; minutes: number; road: string }[],
    ]),
  );
  for (const r of s.roads) {
    const state = status[r.id] ?? "operational";
    if (state === "closed" || (state === "uncertain" && !optimistic)) continue;
    graph.get(r.from)!.push({ to: r.to, minutes: r.minutes, road: r.id });
    graph.get(r.to)!.push({ to: r.from, minutes: r.minutes, road: r.id });
  }
  return graph;
}
export function shortestPath(
  s: Scenario,
  status: Statuses,
  start: string,
  end: string,
  optimistic = false,
) {
  const g = buildGraph(s, status, optimistic),
    dist = new Map(s.nodes.map((n) => [n.id, Infinity])),
    prev = new Map<string, { node: string; road: string }>(),
    pending = new Set(g.keys());
  if (!g.has(start) || !g.has(end))
    return { minutes: Infinity, roads: [] as string[] };
  dist.set(start, 0);
  while (pending.size) {
    const u = [...pending].sort((a, b) => dist.get(a)! - dist.get(b)!)[0];
    pending.delete(u);
    if (!Number.isFinite(dist.get(u)!)) break;
    if (u === end) break;
    for (const e of g.get(u)!) {
      const d = dist.get(u)! + e.minutes;
      if (d < dist.get(e.to)!) {
        dist.set(e.to, d);
        prev.set(e.to, { node: u, road: e.road });
      }
    }
  }
  const roads: string[] = [];
  let cur = end;
  while (prev.has(cur)) {
    const p = prev.get(cur)!;
    roads.unshift(p.road);
    cur = p.node;
  }
  return { minutes: dist.get(end)!, roads };
}
export function components(s: Scenario, status: Statuses, optimistic = false) {
  const g = buildGraph(s, status, optimistic),
    seen = new Set<string>(),
    groups: string[][] = [];
  for (const id of g.keys()) {
    if (seen.has(id)) continue;
    const group: string[] = [],
      stack = [id];
    seen.add(id);
    while (stack.length) {
      const u = stack.pop()!;
      group.push(u);
      for (const e of g.get(u)!)
        if (!seen.has(e.to)) {
          seen.add(e.to);
          stack.push(e.to);
        }
    }
    groups.push(group);
  }
  return groups;
}
export function analyze(s: Scenario, status: Statuses, optimistic = false) {
  const groups = components(s, status, optimistic);
  const communities = s.nodes
    .filter((n) => n.kind === "community")
    .map((n) => {
      const group = groups.find((g) => g.includes(n.id))!;
      return {
        ...n,
        hospital: s.nodes.some(
          (f) => f.kind === "hospital" && group.includes(f.id),
        ),
        shelter: s.nodes.some(
          (f) => f.kind === "shelter" && group.includes(f.id),
        ),
        isolated: group.length === 1,
      };
    });
  const served = communities.filter((n) => n.hospital && n.shelter),
    population = s.nodes.reduce((a, n) => a + n.population, 0),
    servedPopulation = served.reduce((a, n) => a + n.population, 0);
  // Each resident earns one point per essential service reachable; each fully served community adds 250.
  const score = communities.reduce(
    (a, n) =>
      a +
      n.population * (Number(n.hospital) + Number(n.shelter)) +
      (n.hospital && n.shelter ? 250 : 0),
    0,
  );
  return {
    communities,
    groups,
    served: served.length,
    servedPopulation,
    population,
    score,
    isolated: communities.filter((n) => !n.hospital && !n.shelter).length,
    coverage: Math.round((100 * servedPopulation) / population),
  };
}
export function bottlenecks(s: Scenario, status: Statuses) {
  const count = components(s, status).length;
  return s.roads
    .filter(
      (r) =>
        (status[r.id] ?? "operational") === "operational" &&
        components(s, { ...status, [r.id]: "closed" }).length > count,
    )
    .map((r) => r.id);
}
