/* Generated from the versioned Pydantic operational contracts. */

export type Record =
  (Incident | Evidence | Road | Site | Demand | Resource | Scenario | Inspection | Policy | Assignment) | SolveSnapshot;
export type Version = "setu.v1";
export type OrganizationId = string;
export type IncidentId = string;
export type Id = string;
export type Revision = number;
export type Kind = "incident";
export type Title = string;
export type Timezone = string;
export type Mode = "live" | "historical" | "exercise";
export type Version1 = "setu.v1";
export type OrganizationId1 = string;
export type IncidentId1 = string;
export type Id1 = string;
export type Revision1 = number;
export type Kind1 = "evidence";
export type Source = string;
export type SourceRevision = string;
export type PayloadSha256 = string;
export type Time = string | null;
export type Precision = "day" | "minute" | "second" | "fractional" | "unknown";
export type Received = string;
export type Start = string;
export type End = string;
export type Crs = "OGC:CRS84";
/**
 * @minItems 4
 */
export type Ring = [[number, number], [number, number], [number, number], [number, number], ...[number, number][]];
export type Units = string | null;
export type Datum = string | null;
export type Flags = string[];
export type Provenance = string;
export type Review = "pending" | "accepted" | "rejected";
export type Version2 = "setu.v1";
export type OrganizationId2 = string;
export type IncidentId2 = string;
export type Id2 = string;
export type Revision2 = number;
export type Kind2 = "road";
export type FromNode = string;
export type ToNode = string;
/**
 * @minItems 2
 */
export type LineCrs84 = [[number, number], [number, number], ...[number, number][]];
/**
 * @minItems 1
 */
export type Modes = [string, ...string[]];
export type TraversalS = number;
export type Bridge = boolean;
export type Tunnel = boolean;
export type Layer = number;
export type Reason = string;
/**
 * @minItems 1
 */
export type Modes1 = [string, ...string[]];
export type Restrictions = Restriction[];
export type Version3 = "setu.v1";
export type OrganizationId3 = string;
export type IncidentId3 = string;
export type Id3 = string;
export type Revision3 = number;
export type Kind3 = "service";
export type Entrance = string;
export type Service = "water" | "clinic" | "shelter";
export type OpenIntervals = Window[];
export type SetupS = number;
export type WaterStockMl = number | null;
export type WaterThroughputMlH = number | null;
export type Staff = number | null;
export type AccessModes = string[];
export type Version4 = "setu.v1";
export type OrganizationId4 = string;
export type IncidentId4 = string;
export type Id4 = string;
export type Revision4 = number;
export type Kind4 = "demand";
export type OriginNode = string;
export type People = number | null;
export type WaterMlPerPersonHour = number | null;
export type MobilityMode = string;
export type Provenance1 = string;
export type MissingFlags = string[];
export type Version5 = "setu.v1";
export type OrganizationId5 = string;
export type IncidentId5 = string;
export type Id5 = string;
export type Revision5 = number;
export type Kind5 = "resource";
export type LocationNode = string;
export type Capabilities = string[];
export type Equipment = string[];
export type StockMl = number;
export type Destination = string;
export type Interruptible = boolean;
export type Commitments = Commitment[];
export type Version6 = "setu.v1";
export type OrganizationId6 = string;
export type IncidentId6 = string;
export type Id6 = string;
export type Revision6 = number;
export type Kind6 = "scenario";
export type Restrictions1 = [string, Restriction][];
export type Assumptions = string[];
export type Provenance2 = string;
export type Version7 = "setu.v1";
export type OrganizationId7 = string;
export type IncidentId7 = string;
export type Id7 = string;
export type Revision7 = number;
export type Kind7 = "inspection";
export type Node = string;
/**
 * @minItems 1
 */
export type PermittedResources = [string, ...string[]];
export type TravelS = number;
export type ObservationS = number;
export type ResultDelayS = number;
/**
 * @minItems 1
 */
export type PossibleOutcomes = [string, ...string[]];
export type ReliabilityAssumption = string;
export type Version8 = "setu.v1";
export type OrganizationId8 = string;
export type IncidentId8 = string;
export type Id8 = string;
export type Revision8 = number;
export type Kind8 = "policy";
export type InputHash = string;
export type ResourceId = string;
export type Action = "wait" | "continue" | "inspect" | "respond" | "review";
export type TargetId = string;
export type Initial = Command[];
export type InspectionId = string;
export type ObservedOutcome = string;
export type Commands = Command[];
export type Branches = Branch[];
export type OnUnknown = "stop" | "review";
export type Assumptions1 = string[];
export type ScenarioId = string;
export type UnmetPersonSeconds = number;
export type DeadlinePeopleServed = number;
export type Metrics = Metric[];
export type SearchScope = string;
export type Status = "complete_within_declared_space" | "feasible_incomplete";
export type Version9 = "setu.v1";
export type OrganizationId9 = string;
export type IncidentId9 = string;
export type Id9 = string;
export type Revision9 = number;
export type Kind9 = "assignment";
export type PolicyId = string;
export type RunId = string;
export type ResourceId1 = string;
/**
 * @minItems 1
 */
export type History = [Transition, ...Transition[]];
export type Actor = string;
export type At = string;
export type State = "reserved" | "acknowledged" | "underway" | "completed" | "cancelled";
export type OutcomeEvidence = string[];
export type Version10 = "snapshot.v1";
export type RegionVersion = string;
export type EngineRevision = string;
export type ObjectiveVersion = "water.v1";
export type PlanningClock = string;
export type HorizonS = number;
export type Inputs = (Evidence | Road | Site | Demand | Resource | Scenario | Inspection)[];
export type CandidateRoutes = string[][];
export type Assumptions2 = string[];

export interface OperationalPayload {
  record: Record;
}
export interface Incident {
  version: Version;
  organization_id: OrganizationId;
  incident_id: IncidentId;
  id: Id;
  revision: Revision;
  kind: Kind;
  title: Title;
  timezone: Timezone;
  mode: Mode;
}
export interface Evidence {
  version: Version1;
  organization_id: OrganizationId1;
  incident_id: IncidentId1;
  id: Id1;
  revision: Revision1;
  kind: Kind1;
  source: Source;
  source_revision: SourceRevision;
  payload_sha256: PayloadSha256;
  observed: SourceTime;
  issued: SourceTime;
  received: Received;
  validity: Window | null;
  footprint: Footprint | null;
  units: Units;
  datum: Datum;
  flags: Flags;
  provenance: Provenance;
  review: Review;
}
export interface SourceTime {
  time: Time;
  precision: Precision;
}
export interface Window {
  start: Start;
  end: End;
}
export interface Footprint {
  crs: Crs;
  ring: Ring;
}
export interface Road {
  version: Version2;
  organization_id: OrganizationId2;
  incident_id: IncidentId2;
  id: Id2;
  revision: Revision2;
  kind: Kind2;
  from_node: FromNode;
  to_node: ToNode;
  line_crs84: LineCrs84;
  modes: Modes;
  traversal_s: TraversalS;
  bridge: Bridge;
  tunnel: Tunnel;
  layer: Layer;
  restrictions: Restrictions;
}
export interface Restriction {
  effective: Window;
  reason: Reason;
  modes: Modes1;
}
export interface Site {
  version: Version3;
  organization_id: OrganizationId3;
  incident_id: IncidentId3;
  id: Id3;
  revision: Revision3;
  kind: Kind3;
  entrance: Entrance;
  service: Service;
  open_intervals: OpenIntervals;
  setup_s: SetupS;
  water_stock_ml: WaterStockMl;
  water_throughput_ml_h: WaterThroughputMlH;
  staff: Staff;
  access_modes: AccessModes;
}
export interface Demand {
  version: Version4;
  organization_id: OrganizationId4;
  incident_id: IncidentId4;
  id: Id4;
  revision: Revision4;
  kind: Kind4;
  origin_node: OriginNode;
  people: People;
  water_ml_per_person_hour: WaterMlPerPersonHour;
  mobility_mode: MobilityMode;
  provenance: Provenance1;
  missing_flags: MissingFlags;
}
export interface Resource {
  version: Version5;
  organization_id: OrganizationId5;
  incident_id: IncidentId5;
  id: Id5;
  revision: Revision5;
  kind: Kind5;
  location_node: LocationNode;
  available: Window;
  capabilities: Capabilities;
  equipment: Equipment;
  stock_ml: StockMl;
  commitments: Commitments;
}
export interface Commitment {
  interval: Window;
  destination: Destination;
  interruptible: Interruptible;
}
export interface Scenario {
  version: Version6;
  organization_id: OrganizationId6;
  incident_id: IncidentId6;
  id: Id6;
  revision: Revision6;
  kind: Kind6;
  restrictions: Restrictions1;
  assumptions: Assumptions;
  provenance: Provenance2;
}
export interface Inspection {
  version: Version7;
  organization_id: OrganizationId7;
  incident_id: IncidentId7;
  id: Id7;
  revision: Revision7;
  kind: Kind7;
  node: Node;
  permitted_resources: PermittedResources;
  travel_s: TravelS;
  observation_s: ObservationS;
  result_delay_s: ResultDelayS;
  possible_outcomes: PossibleOutcomes;
  reliability_assumption: ReliabilityAssumption;
}
export interface Policy {
  version: Version8;
  organization_id: OrganizationId8;
  incident_id: IncidentId8;
  id: Id8;
  revision: Revision8;
  kind: Kind8;
  input_hash: InputHash;
  initial: Initial;
  branches: Branches;
  on_unknown: OnUnknown;
  assumptions: Assumptions1;
  metrics: Metrics;
  search_scope: SearchScope;
  status: Status;
}
export interface Command {
  resource_id: ResourceId;
  action: Action;
  target_id: TargetId;
  interval: Window;
}
export interface Branch {
  inspection_id: InspectionId;
  observed_outcome: ObservedOutcome;
  commands: Commands;
}
export interface Metric {
  scenario_id: ScenarioId;
  unmet_person_seconds: UnmetPersonSeconds;
  deadline_people_served: DeadlinePeopleServed;
}
export interface Assignment {
  version: Version9;
  organization_id: OrganizationId9;
  incident_id: IncidentId9;
  id: Id9;
  revision: Revision9;
  kind: Kind9;
  policy_id: PolicyId;
  run_id: RunId;
  resource_id: ResourceId1;
  reservation: Window;
  history: History;
  outcome_evidence: OutcomeEvidence;
}
export interface Transition {
  actor: Actor;
  at: At;
  state: State;
}
export interface SolveSnapshot {
  version: Version10;
  incident: Incident;
  region_version: RegionVersion;
  engine_revision: EngineRevision;
  objective_version: ObjectiveVersion;
  planning_clock: PlanningClock;
  horizon_s: HorizonS;
  inputs: Inputs;
  candidate_routes: CandidateRoutes;
  assumptions: Assumptions2;
}
