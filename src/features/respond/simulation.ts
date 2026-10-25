import type { Scenario, Statuses } from "../../types";
export const stepNames = [
  "Normal conditions",
  "Emerging threat",
  "Disaster impact",
  "Connectivity analysis",
  "Resource constraints",
  "Restoration optimization",
  "Recovery",
  "Results",
];
export function initialState() {
  return { statuses: {} as Statuses, severity: 0, budget: 300 };
}
export function stepState(s: Scenario, step: number, repairs: string[] = []) {
  const statuses: Statuses = {};
  if (step >= 2) s.disruptions.forEach((id) => (statuses[id] = "closed"));
  if (step >= 6) repairs.forEach((id) => (statuses[id] = "operational"));
  return {
    statuses,
    severity: step >= 1 ? 65 : 0,
    budget:
      step >= 6
        ? 300 -
          repairs.reduce(
            (sum, id) => sum + s.roads.find((r) => r.id === id)!.cost,
            0,
          )
        : 300,
  };
}
