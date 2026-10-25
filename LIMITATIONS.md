# Prototype limitations and roadmap

## Data provenance

All infrastructure topology, road and bridge geometry, community populations, facility placements, travel times, repair costs and damage scores are synthetic demonstration inputs. Community labels sometimes refer to broad real regional names, but no node claims to represent a surveyed or operational facility. Longitude and latitude are approximate regional placements derived from schematic positions. Louisiana is Hammond/Tangipahoa-inspired; Nepal is an illustrative monsoon valley. The two scenarios intentionally share topology and illustrative populations.

A small OpenStreetMap Overpass request was attempted, but DNS/network access failed. No observed OSM geometry, verified historical flood extent, satellite analysis, historical disaster statistics or live observations are included. Observed geographic information is limited to the regional context of Hammond/Tangipahoa and Nepal. No claim is made about a specific historical disaster or forecast.

## Computational assumptions

Floods are schematic river buffers; there is no elevation, rainfall, drainage, flow physics or calibrated inundation model. Exposure is a geometric intersection, not a failure probability or engineering assessment. The six impact closures are predefined exercise events, independent of the severity slider.

Roads are bidirectional and all operational connections are traversable under the model. Shortest-path minutes are illustrative weights. There is no real routing guidance, congestion, capacity, travel restriction, vehicle class or uncertainty probability. Unknown links are conservatively excluded; the optimistic calculation is only an upper bound.

Medical and shelter access measures connectivity to at least one node of each type. There is no staffing, stock, occupancy, quality, distance threshold, or jurisdiction model. Costs and populations have no uncertainty intervals. Community objective weights are policy assumptions for illustration, not validated societal benefit estimates.

The restoration search is exact for the configured graph and objective, but exponential in the number of damaged edges. The six-closure scenario is its intended live demonstration scale. The result is a planning scenario, not an authorization to repair or use infrastructure. Unknown links cannot be “repaired” by the optimizer without first assigning a confirmed closure status.

## Operational limitations

There is no trained predictive ML model, real-time flood prediction, glacier-collapse prediction, satellite damage identification, rescue dispatch, bridge-safety certification or operational navigation. No authentication, multi-user synchronization, server, persistent database, audit authority or operational integration is included. Incidents and status changes remain in browser memory until reset/reload; JSON export permits a local exercise snapshot. Evidence fields store text supplied by the user and do not independently verify it.

The offline map is a zoomable schematic, not an authoritative cartographic basemap. It has no remote tiles and no free map panning. The guided chart shows fixed exercise checkpoints calculated from the graph; it does not track arbitrary user edits over time. Guided step changes reconstruct exercise state and the appropriate budget for that checkpoint. There is no automated timer or pause button because progression is manual.

## Planned capabilities, not implemented

- Verified, licensed road and facility datasets with survey provenance and updates.
- Terrain-aware hydrological exposure and calibration against verified historical events.
- Probabilistic infrastructure disruption models with uncertainty and model validation.
- Satellite-based damage assessment with human verification.
- Scalable restoration scheduling, repair crews, durations, capacity and service demand.
- Partner-reviewed workflows, incident provenance, access control and durable audit history.

External data and operational integrations require research validation, permissions and responsible human review. The prototype makes no claim about contest eligibility or development provenance beyond its actual source and locally verified behavior.
