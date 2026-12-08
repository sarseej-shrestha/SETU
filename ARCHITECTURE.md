# SETU architecture

## Application

A single React + TypeScript frontend runs with Vite. Tailwind CSS supplies a utility/reset foundation; the dashboard’s responsive visual system is in `src/styles.css`. Lucide supplies interface icons and Recharts renders the recovery comparison. All assets and datasets are local. The SVG map needs no external tiles, geocoder or WebGL runtime.

- `src/types/`: typed places, road edges, scenarios, infrastructure statuses and incidents.
- `src/data/`: two illustrative regional datasets sharing a deliberate demonstration topology.
- `src/lib/graph/`: graph construction, components, reachability, shortest paths and bottlenecks.
- `src/lib/optimization/`: exact restoration search and severity baseline.
- `src/features/anticipate/`: segment geometry and flood exposure.
- `src/features/respond/`: deterministic lifecycle transitions and reset state.
- `src/components/`: interactive offline network map.
- `src/App.tsx`: shared session state, module controls and recovery planner interface.
- `src/tests/`: analytical correctness tests.
- `scripts/browser-check.mjs`: real-browser workflow, offline checks and screenshots.

## Domain and units

Each place has an ID, kind (community, hospital or shelter), illustrative population, schematic coordinates, and longitude/latitude. Computational geometry uses schematic coordinates. Longitude/latitude are retained as regional context and are not a projected survey. Roads are undirected edges with positive travel-minute weights, a bridge flag, repair cost in thousands of USD and a synthetic damage score out of 100. Road statuses are maintained separately from immutable scenario data.

Communities qualify as fully served if they can reach at least one hospital and one shelter. The two facilities need not be at the same node. Population is counted once for fully served metrics. “Without either service” means neither facility type is reachable; the separate node-level `isolated` property means a singleton component. A community can retain one service while losing the other. The display distinguishes these cases.

## Graph algorithms

Graph construction creates an adjacency list for all nodes and both directions of each usable edge. Missing statuses mean operational. Closed and uncertain edges are excluded from confirmed access. An explicitly optimistic calculation includes uncertain edges to show the possible upper bound, without promoting them to confirmed operational status.

Depth-first traversal calculates disconnected components in O(V+E). Essential-service reachability follows component membership. Dijkstra calculates nonnegative-weight shortest paths and returns edge IDs and total illustrative minutes; an unreachable destination yields Infinity and no route. The small implementation scans remaining nodes for the minimum, O(V²+E). Cut-edge detection removes each operational edge and compares component counts, O(E(V+E)). This intentionally favors clarity for the 14-node graph.

## Spatial hazard simulation

The river is a polyline in schematic map space. Flood severity determines a buffer half-width: zero at severity zero, otherwise `12 + 1.1 × severity` map units. A road is exposed when its straight segment’s minimum distance to any river segment is within that buffer. Segment crossing uses orientation tests and bounding boxes; remaining distances use clamped point-to-segment projection. The map renders the same corridor width with round joins and caps. These are geometric exposure estimates, not hydrological forecasts. Exposure never changes road status automatically. Applying impact uses a clearly predefined exercise event list.

## Restoration objective

For each community c with illustrative population P(c), define H(c) as 1 when a hospital is reachable and S(c) as 1 when a shelter is reachable. Score:

`F(G) = Σc [ P(c) × (H(c) + S(c)) + 250 × H(c) × S(c) ]`

A plan’s benefit is `F(repaired graph) − F(current graph)`. This weights population access to each essential service and gives a small additional preference to the number of fully served communities. The combination can reward partial service restoration. It does not minimize route travel time or model facility capacity. The metric “reconnected communities” is the increase in communities with both services, not necessarily newly connected graph vertices.

Only confirmed closed edges are repair candidates. All positive-cost subsets under the budget are evaluated with the same graph analysis engine. Recursive enumeration prunes branches only when their cost exceeds budget. The best score wins; equal scores select lower cost. An empty plan wins zero-benefit ties. Runtime is exponential in the number of closures, appropriate for the six-edge demo; this is not a large-network solver.

The baseline sorts closed edges by descending damage score, with edge ID breaking ties, and greedily takes every affordable edge. It uses the same budget, scoring and reachability rules. A costly early baseline repair may preclude a more useful combination. Combined repairs can unlock access unavailable to any single repair.

Individual repair buttons show standalone gains. The optimizer evaluates combinations, so standalone rankings do not dictate its choice. Applying a plan reopens selected edges and subtracts their costs from the budget. It represents a planning action within the exercise, not expenditure or engineering authorization.

## State and consistency

React owns scenario ID, status overrides, severity, remaining budget, selected road/node, route endpoints and incident log. Memoized graph metrics and repair comparisons derive from the same scenario and status map used to render the map. Changing damage or budget invalidates the visible optimization result. Manual navigation between modules retains shared state. Scenario changes and Reset clear session changes. Guided step navigation reconstructs deterministic snapshots, including repair selection from exact search on the damaged graph and the remaining budget after recovery; previous steps are reproducible.

The recovery impact chart is explicitly labeled as the guided scenario. It compares normal conditions, predefined disruption, and the computed $300k restoration. Current live metrics above the map always reflect current user edits. JSON reports describe the current session.

## Tradeoffs

A schematic offline map and in-memory state remove API availability, authentication and database setup risks for a recorded demonstration. There is no durability across reloads; JSON export captures an exercise record. Exact search provides an auditable optimum for small datasets; production scale would require decomposition, mixed-integer methods or approximation. All scientific claims are limited to implemented geometry and graph calculations.

## Incident lifecycle extension

Scoped field reports carry optional position and observation time, a supporting reference and an explicit disputed report ID. Duplicate writes return the original receipt. A dispute links two records for coordinator review. Content similarity does not merge independent observations. The regional diagram draws versioned OSM segments and exercise locations locally; the incident list describes reported locations without WebGL or tiles.

Exercise reassessment creates a new immutable planning revision from the Robert package, with operator-confirmed residual demand, positions and access assumptions. It excludes active crew reservations and deducts outstanding stock promises from physical stock. A previously approved assignment retains its own snapshot. A crew returning to a start node requires commander confirmation. Consumption measures water used; the system has no independent delivery sensor.

Recovery tasks and incident closure are organization-scoped SQL commands. Closing locks the incident, checks unfinished work, advances the revision and captures a versioned after-action document in the same transaction. Later writes requiring an incident revision or solve job are rejected. Operators may read or export the closed record. An 8-second request-read timeout and 120 database-ticket attempts per rolling minute bound each synchronous demo planner instance.
