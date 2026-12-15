import { optimize } from "./optimization";
import type { Scenario } from "../types";
self.onmessage = () => {
  for (const size of [100, 1000, 5000]) {
    const s: Scenario = {
      id: "benchmark",
      name: "Generated chain",
      provenance: "Synthetic",
      river: [],
      disruptions: [],
      subtitle: "",
      nodes: Array.from({ length: size }, (_, i) => ({
        id: String(i),
        name: String(i),
        population: i < 2 ? 0 : 1,
        kind: i === 0 ? "hospital" : i === 1 ? "shelter" : "community",
        xy: [i, 0],
        coordinates: [0, 0],
      })),
      roads: Array.from({ length: size - 1 }, (_, i) => ({
        id: String(i),
        name: String(i),
        from: String(i),
        to: String(i + 1),
        bridge: false,
        minutes: 1,
        cost: 1,
        damage: 1,
      })),
    };
    const status = Object.fromEntries(
      [1, 2, 3].map((j) => [Math.floor((j * size) / 4), "closed" as const]),
    );
    const start = performance.now();
    const plan = optimize(s, status, 3);
    self.postMessage({
      size,
      elapsed: performance.now() - start,
      evaluated: plan.evaluated,
    });
  }
};
