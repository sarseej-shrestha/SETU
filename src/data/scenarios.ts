import type { Place, Road, Scenario, Point } from "../types";
const positions: Point[] = [
  [140, 130],
  [360, 105],
  [610, 105],
  [830, 180],
  [160, 350],
  [385, 330],
  [650, 335],
  [850, 480],
  [280, 540],
  [560, 560],
  [100, 235],
  [470, 200],
  [440, 470],
  [770, 280],
];
const names = [
  "University quarter",
  "North Hammond",
  "Natalbany community",
  "East Tangipahoa",
  "West Hammond",
  "Hammond center",
  "East Hammond",
  "Southeast community",
  "Ponchatoula north",
  "Robert community",
  "West medical hub",
  "Central medical hub",
  "Parish supply center",
  "East shelter",
];
const populations = [
  1400, 2300, 1800, 1600, 2100, 3200, 1900, 1300, 2400, 1700, 0, 0, 0, 0,
];
const links: [number, number, number, number, boolean?][] = [
  [0, 1, 75, 70],
  [0, 4, 100, 45],
  [0, 10, 45, 35],
  [4, 10, 70, 60],
  [4, 5, 170, 90, true],
  [1, 5, 90, 50],
  [1, 11, 110, 65],
  [5, 11, 60, 80],
  [5, 12, 80, 50],
  [4, 8, 130, 65],
  [8, 12, 65, 40],
  [12, 9, 120, 60, true],
  [11, 2, 180, 95, true],
  [2, 6, 110, 70],
  [2, 3, 95, 40],
  [3, 13, 85, 45],
  [6, 13, 70, 35],
  [6, 7, 120, 55],
  [7, 9, 90, 60],
  [6, 9, 140, 85, true],
  [5, 6, 200, 100, true],
];
const valleyPopulations = [
  950, 1350, 2400, 860, 1560, 2850, 1220, 740, 1140, 1830, 0, 0, 0, 0,
];
function create(id: string, nepal = false): Scenario {
  const nodes: Place[] = positions.map((xy, i) => ({
    id: `n${i}`,
    name: nepal
      ? [
          "Helambu ridge",
          "Timbu terrace",
          "Riverside east",
          "Eastern terrace",
          "Lower ridge",
          "Melamchi bazaar",
          "East bank",
          "Lowland community",
          "Southern terrace",
          "River bend",
          "Ridge medical hub",
          "Valley medical hub",
          "Relief supply hub",
          "East evacuation hub",
        ][i]
      : names[i],
    kind: i < 10 ? "community" : i < 12 ? "hospital" : "shelter",
    population: (nepal ? valleyPopulations : populations)[i],
    xy,
    coordinates: nepal
      ? [85.52 + xy[0] / 10000, 27.87 - xy[1] / 10000]
      : [-90.51 + xy[0] / 10000, 30.56 - xy[1] / 10000],
  }));
  const roads: Road[] = links.map(([a, endpoint, cost, damage, bridge], i) => {
    const b = nepal && i === 18 ? 2 : endpoint;
    return {
      id: `r${i}`,
      name: bridge
        ? [
            "West canal bridge",
            "South crossing",
            "North river bridge",
            "Lower river bridge",
            "Central river bridge",
          ][[4, 11, 12, 19, 20].indexOf(i)]
        : `${nodes[a].name}–${nodes[b].name} link`,
      from: `n${a}`,
      to: `n${b}`,
      bridge: !!bridge,
      cost: nepal ? Math.round(cost * 0.7) : cost,
      damage,
      minutes: Math.round(
        Math.hypot(
          positions[a][0] - positions[b][0],
          positions[a][1] - positions[b][1],
        ) / 35,
      ),
    };
  });
  return {
    id,
    name: nepal ? "Nepal · Melamchi Valley" : "Louisiana · Tangipahoa Parish",
    subtitle: nepal
      ? "Illustrative monsoon scenario · Melamchi Valley"
      : "Hammond regional planning area",
    nodes,
    roads,
    disruptions: nepal
      ? ["r11", "r12", "r20", "r14", "r15"]
      : ["r12", "r11", "r20", "r17", "r15", "r19"],
    river: [
      [540, 0],
      [510, 120],
      [550, 230],
      [520, 350],
      [570, 470],
      [600, 650],
    ],
    provenance:
      "Synthetic infrastructure, facilities, populations and repair estimates. Coordinates are illustrative regional placements; no observed road geometry or historical event records are included.",
  };
}
export const scenarios = [create("louisiana"), create("nepal", true)];
