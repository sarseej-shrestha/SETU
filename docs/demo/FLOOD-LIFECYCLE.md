# Melamchi flood operations workspace

Sarseej Shrestha and Raman · Southeastern Louisiana University.

- [x] Keep the submitted /demo route and authenticated /operations boundary.
- [x] Add a dated Nepal evidence package, readiness calculations and asset selection.
- [x] Connect reviewed evidence to revised inputs and the existing solve and approval commands.
- [x] Reuse field execution, stock reconciliation and recovery audit and export.
- [x] Record final staging verification and deployment revisions.

## Evidence and calculations

The exercise uses two OpenStreetMap road segments already imported by the Melamchi corridor pack. The prepared depot and water entrance are exercise positions. The exercise's two crews, demand, stock, staffing, safe waiting and travel times are assumptions. The readiness projection uses elapsed time, a constant 500 mL/person-hour demand and the existing scenario’s water throughput. Delivery starts after travel, closure delay and setup. Available stock, sealed load and carrying limit cap service. Committed carrier time prevents a new dispatch. No issued river-discharge forecast for these segments was verified. Projection time is relative to exercise issue time T+0.

The [UNOSAT Melamchi impact analysis](https://www.un.org.np/map/landslides-impact-analysis-melamchi-municipality-bagmati-province-nepal-24-june-2021) uses Sentinel-2 imagery from June 24, 2021 at 05:10 UTC and 10 m resolution. The vector clip comes from its S2 AnalysisExtent and LandslideExtent shapefiles, transformed to EPSG:4326, repaired and cropped for rendering. Distances use EPSG:32645 before simplification. Both roads lie in the analysis footprint and neither intersects mapped landslide polygons. The exercise uses a 50 m proximity threshold to request verification. The July 2 flood and analysis shapefile layers produced no features in the corridor clip. There is no validated inundation overlay for this corridor in the release.

Two regional JPEGs were obtained from [NASA GIBS Terra MODIS true color](https://gis.earthdata.nasa.gov/portal/home/item.html?id=780c03ffe3dc42e8bb03ca3b07bb283e), 250 m source imagery, June 14 and June 24, 2021, WGS84 bounds 85.50,27.77,85.65,27.91. Regional imagery gives visual context and a georeferenced before/after swipe. The coverage footprint shows where the provider performed the separate classification. It does not provide a per-pixel cloud or quality mask. The swipe is visual comparison only and is not labeled as change detection.

Applying a reviewed report as a clear or uncertain crossing creates an incident revision and snapshots the selected evidence ID, condition and uncertainty set. Existing assignments block changes. The hosted planner runs the existing leximax objective and route search. Asset verification and work use the existing recovery task record and audit events, with asset ID and source reference in the assessment. Exercise restoration requires a recorded human outcome. The after-action export includes recovery tasks, reports, decisions, handover and consumption.

## Staging verification (2026-12-14)

Canonical URL: https://setu-development.onrender.com/demo

| Check | Result |
| --- | --- |
| Signed-out direct `/demo` access, no password/gate | Pass |
| Full lifecycle: readiness → evidence → plan → approve → field → offline sync → recovery → export | Pass (`scripts/public-demo-check.mjs`, incident `8335005f-f6a6-42d9-a0b3-26a8a7c70758`) |
| Two fresh sessions: distinct tokens, independent evidence, refresh preserve, reset scoped | Pass (`scripts/isolation-check.mjs`) |
| `/operations` remains password-gated | Pass |
| Hosted planner cold-start solve | Pass (within lifecycle check) |

Frontend base revision with Melamchi lifecycle: `6ab1dbf`. Imagery-compare polish follows on this branch. Planner revision remains `1de0a88`.

## Release

Follow [public deployment and rollback](PUBLIC-DEMO.md) on release/december-2026. Roll back the frontend to `ac1af2d` if necessary for the pre-lifecycle shell, or to `6ab1dbf` to keep lifecycle without imagery swipe polish. The lifecycle database change replaces only the scoped sandbox command implementation. Leaving it installed supports the earlier frontend. The authenticated route is `/operations`. The existing planner revision is `1de0a88`.
