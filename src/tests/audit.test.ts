import { describe, it, expect } from "vitest";
import { scenarios } from "../data/scenarios";
import { stepState } from "../features/respond/simulation";
import { optimize } from "../lib/optimization";
import { failures, frontier, subsets, stress, runs } from "../lib/audit";
import { observations } from "../components/Gauges";
describe("Independent audit", () => {
  for (const s of scenarios) {
    const state = stepState(s, 2).statuses;
    it("certifies scores and lower cost tie breaks for " + s.id, () => {
      const points = subsets(s, state);
      expect(points.length).toBe(2 ** s.disruptions.length);
      for (const budget of [0, 150, 300, 500]) {
        const plan = optimize(s, state, budget);
        const eligible = points.filter((p) => p.cost <= budget);
        expect(plan.evaluated).toBe(eligible.length);
        expect(Math.max(...eligible.map((p) => p.score))).toBe(
          plan.best.metrics.score,
        );
        expect(
          eligible.find((p) => p.score === plan.best.metrics.score)?.cost,
        ).toBe(plan.best.cost);
      }
      const plan = optimize(s, state, 300);
      expect(plan.best.metrics.served).toBe(10);
      expect(
        frontier(points).some(
          (p) =>
            p.cost < plan.baseline.cost &&
            p.servedPopulation > plan.baseline.metrics.servedPopulation,
        ),
      ).toBe(true);
    });
    it(
      "replays paired draws and measures current bridge dependence for " + s.id,
      () => {
        const plan = optimize(s, state, 300);
        const sim = stress(s, state, 300, plan);
        expect(stress(s, state, 300, plan)).toEqual(sim);
        expect(
          sim.stats.every((x) => x.counts.reduce((a, b) => a + b) === runs),
        ).toBe(true);
        expect(failures(s, {}).every((r) => r.lost === 0)).toBe(true);
        const restored = stepState(s, 6, plan.best.ids).statuses;
        expect(failures(s, restored).some((r) => r.bridge && r.lost > 0)).toBe(
          true,
        );
      },
    );
  }
  it("rejects wrong units, missing values, invalid times and unrelated stations", () => {
    const good = {
      monitoring_location_id: "USGS-07375500",
      parameter_code: "00065",
      time: "2020-01-01T00:00:00Z",
      unit_of_measure: "ft",
      value: "0",
    };
    expect(
      observations({
        features: [
          {},
          { value: "" },
          { value: "-999999" },
          { unit_of_measure: "m" },
          { time: "bad" },
          { monitoring_location_id: "unknown" },
        ].map((p) => ({ properties: { ...good, ...p } })),
      }),
    ).toHaveLength(1);
  });
});
