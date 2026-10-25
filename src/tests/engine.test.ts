import { describe, expect, it } from "vitest";
import { scenarios } from "../data/scenarios";
import {
  analyze,
  bottlenecks,
  buildGraph,
  components,
  shortestPath,
} from "../lib/graph";
import { optimize } from "../lib/optimization";
import {
  exposure,
  segmentDistance,
  segmentsDistance,
} from "../features/anticipate/spatial";
import { initialState, stepState } from "../features/respond/simulation";
import type { Scenario, Statuses } from "../types";
const s = scenarios[0],
  damaged = stepState(s, 2).statuses;
const tiny: Scenario = {
  ...s,
  nodes: s.nodes
    .slice(0, 3)
    .map((n, i) => ({
      ...n,
      id: String(i),
      kind: i === 2 ? "hospital" : "community",
    })),
  roads: [
    {
      id: "a",
      name: "a",
      from: "0",
      to: "1",
      bridge: true,
      cost: 50,
      damage: 100,
      minutes: 2,
    },
    {
      id: "b",
      name: "b",
      from: "1",
      to: "2",
      bridge: false,
      cost: 100,
      damage: 50,
      minutes: 3,
    },
  ],
  disruptions: ["a", "b"],
};
describe("Graph engine", () => {
  it("constructs all nodes and bidirectional roads", () => {
    const g = buildGraph(s, {});
    expect(g.size).toBe(14);
    expect([...g.values()].flat()).toHaveLength(42);
  });
  it("calculates weighted shortest paths", () =>
    expect(shortestPath(tiny, {}, "0", "2")).toEqual({
      minutes: 5,
      roads: ["a", "b"],
    }));
  it("normal network has one connected component and all services", () => {
    expect(components(s, {})).toHaveLength(1);
    expect(analyze(s, {}).served).toBe(10);
    expect(analyze(s, {}).coverage).toBe(100);
  });
  it("closure removes edges and makes a path unreachable", () => {
    expect(buildGraph(tiny, { a: "closed" }).get("0")).toHaveLength(0);
    expect(shortestPath(tiny, { a: "closed" }, "0", "2").minutes).toBe(
      Infinity,
    );
  });
  it("detects isolated communities", () => {
    const a = analyze(tiny, { a: "closed" });
    expect(a.communities.find((n) => n.id === "0")?.isolated).toBe(true);
    expect(a.isolated).toBe(1);
  });
  it("service reachability changes after disaster", () => {
    const a = analyze(s, damaged);
    expect(a.served).toBeLessThan(10);
    expect(a.communities.some((n) => !n.hospital && n.shelter)).toBe(true);
  });
  it("uncertain roads never count as confirmed open", () => {
    expect(shortestPath(tiny, { a: "uncertain" }, "0", "2").minutes).toBe(
      Infinity,
    );
    expect(shortestPath(tiny, { a: "uncertain" }, "0", "2", true).minutes).toBe(
      5,
    );
  });
  it("finds cut edges", () =>
    expect(bottlenecks(tiny, {})).toEqual(["a", "b"]));
  it("handles disconnected graphs and invalid endpoints", () => {
    expect(components(tiny, { a: "closed", b: "closed" })).toHaveLength(3);
    expect(shortestPath(tiny, {}, "missing", "2").minutes).toBe(Infinity);
  });
  it("finds an alternative route after one bridge closes", () => {
    expect(
      Number.isFinite(shortestPath(s, { r12: "closed" }, "n2", "n11").minutes),
    ).toBe(true);
  });
});
describe("Exact recovery planning", () => {
  it("improves essential access with real calculated repairs", () => {
    const p = optimize(s, damaged, 300);
    expect(p.best.reconnected).toBeGreaterThan(0);
    expect(p.best.metrics.servedPopulation).toBeGreaterThan(
      p.base.servedPopulation,
    );
  });
  it.each([0, 50, 150, 300, 500, 1000])(
    "respects budget %s and dominates severity baseline",
    (budget) => {
      const p = optimize(s, damaged, budget);
      expect(p.best.cost).toBeLessThanOrEqual(budget);
      expect(p.baseline.cost).toBeLessThanOrEqual(budget);
      expect(p.best.benefit).toBeGreaterThanOrEqual(p.baseline.benefit);
    },
  );
  it("validates exact optimum against independent full subset enumeration", () => {
    const p = optimize(s, damaged, 300),
      rs = s.roads.filter((r) => damaged[r.id] === "closed");
    let best = 0;
    for (let mask = 0; mask < 2 ** rs.length; mask++) {
      let cost = 0;
      const st: Statuses = { ...damaged };
      rs.forEach((r, i) => {
        if (mask & (1 << i)) {
          cost += r.cost;
          st[r.id] = "operational";
        }
      });
      if (cost <= 300)
        best = Math.max(best, analyze(s, st).score - p.base.score);
    }
    expect(p.best.benefit).toBe(best);
  });
  it("compares different repair gains", () => {
    const p = optimize(s, damaged, 300);
    expect(new Set(p.candidates.map((c) => c.benefit)).size).toBeGreaterThan(1);
  });
  it("requires combined repairs when individual interventions cannot restore a path", () => {
    const st: Statuses = { a: "closed", b: "closed" };
    expect(optimize(tiny, st, 150).best.ids.sort()).toEqual(["a", "b"]);
    expect(optimize(tiny, st, 100).best.benefit).toBeLessThan(
      optimize(tiny, st, 150).best.benefit,
    );
  });
  it("excludes uncertainty from confirmed repair candidates", () =>
    expect(optimize(s, { r12: "uncertain" }, 300).best.ids).toEqual([]));
  it("handles invalid budgets and no damage", () => {
    expect(optimize(s, damaged, NaN).best.cost).toBe(0);
    expect(optimize(s, {}, 300).best.ids).toEqual([]);
  });
});
describe("Hazards and lifecycle", () => {
  it("calculates spatial intersections and distances", () => {
    expect(segmentDistance([1, 1], [0, 0], [2, 0])).toBe(1);
    expect(segmentsDistance([0, 0], [2, 2], [0, 2], [2, 0])).toBe(0);
    expect(segmentsDistance([0, 0], [1, 0], [3, 0], [4, 0])).toBe(2);
  });
  it("exposure grows monotonically and normal has none", () => {
    expect(exposure(s, 0)).toEqual([]);
    expect(exposure(s, 100).length).toBeGreaterThanOrEqual(
      exposure(s, 25).length,
    );
    expect(exposure(s, 65).length).toBeGreaterThan(0);
  });
  it("reset produces clean independent state", () => {
    const a = initialState();
    a.statuses.r12 = "closed";
    expect(initialState()).toEqual({ statuses: {}, severity: 0, budget: 300 });
  });
  it("all eight demo steps use actual graph values and recovery plan", () => {
    const p = optimize(s, damaged, 300);
    expect(analyze(s, stepState(s, 0).statuses).served).toBe(10);
    expect(analyze(s, stepState(s, 3).statuses).served).toBe(p.base.served);
    expect(analyze(s, stepState(s, 7, p.best.ids).statuses).score).toBe(
      p.best.metrics.score,
    );
  });
  it.each(scenarios)(
    "scenario $id meets data minimums and reuses engine",
    (scenario) => {
      expect(scenario.nodes.filter((n) => n.kind === "community")).toHaveLength(
        10,
      );
      expect(scenario.nodes.filter((n) => n.kind === "hospital")).toHaveLength(
        2,
      );
      expect(scenario.nodes.filter((n) => n.kind === "shelter")).toHaveLength(
        2,
      );
      expect(scenario.roads.length).toBeGreaterThanOrEqual(15);
      expect(scenario.disruptions.length).toBeGreaterThanOrEqual(5);
      expect(analyze(scenario, {}).coverage).toBe(100);
    },
  );
});
