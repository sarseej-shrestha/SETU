export type Status = "operational" | "closed" | "uncertain";
export type Point = [number, number];
export interface Place {
  id: string;
  name: string;
  kind: "community" | "hospital" | "shelter";
  population: number;
  xy: Point;
  coordinates: Point;
}
export interface Road {
  id: string;
  name: string;
  from: string;
  to: string;
  bridge: boolean;
  minutes: number;
  cost: number;
  damage: number;
}
export interface Scenario {
  id: string;
  name: string;
  subtitle: string;
  nodes: Place[];
  roads: Road[];
  disruptions: string[];
  river: Point[];
  provenance: string;
}
export type Statuses = Record<string, Status>;
export interface Incident {
  actor: string;
  id: number;
  road: string;
  note: string;
  evidence: string;
  verification: "unverified" | "corroborated";
  status: Status;
}
