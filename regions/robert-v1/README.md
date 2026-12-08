# Robert mobile water exercise v1

A ten-minute field exercise covers the connected depot–inspection point–water entrance corridor in a 13-node, 20-directed-edge OpenStreetMap extract. The road graph and the location of the mapped bridge come from real geography. Three other facts are distinct: the exercise designates a mobile entrance on the far road node, the entrance's field suitability is unknown, and the two closure trajectories are fictional. The GFM window overlaps part of the sector and supplies historical context only. It does not establish exposure of this particular bridge.

| Input | Classification and basis |
|---|---|
| Road nodes, directed connections, three components and bridge metadata | Sourced estimate from OpenStreetMap on 2026-11-29. Mapped geometry is attributable, not a road survey. ODbL 1.0 covers the extract and derived geometry. |
| ROBL1 stage | Measured observation, 6.41 ft at 02:30 UTC on 2026-11-30, provided by NOAA NWPS. gauge.json preserves issuance, receipt, original payload hash and revision. |
| Raster flood exposure | Sourced estimate from Copernicus GFM acquired 2024-02-27. The window intersects 680 valid pixels. Fourteen survive permanent-water and exclusion masks, zero classified flooded. Processed 2024-04-25. |
| Three staging locations | Exercise assumption. Depot 123997806, inspection 123997809 and temporary entrance 123997815 are actual OSM road nodes. GeoJSON uses longitude, latitude. Physical facility entrances and legal/accessible loading space are unknown. |
| Route and timing | Exercise assumption. Directed segment lengths use WGS84 geodesic distance between mapped endpoints. Divide by assumed 5 m/s and round seconds up. Apply the entered travel percentage. Two candidate paths connect the depot to the observer and the water entrance. |
| Service and resources | Exercise assumption. Two available crews, one shared depot lot, one disjoint group, single staffed point, continuous operating interval, 20 s setup, 500 mL/person/hour exercise rate. Throughput, reception group size, inspection duration, lot and travel percentage are editable. This rate is a scenario parameter. |
| Restriction, release and costs | Exercise assumption. In sustained or temporary scenarios the crossing may close from time zero until second 600 or 240. Clear uses open edges. Both possible worlds are declared before solving. A scripted observation becomes available on arrival plus the entered inspection time. The model assumes accurate results for these scripts. Delivery costs three exercise units and inspection one. |
| Input changes | Operator supplied on direct edits. CSV and GeoJSON also support measured, sourced estimate, exercise assumption or unknown labels with dates and source descriptions. A coordinator's provenance declaration is recorded verbatim. Missing essential quantities block preparation. New field verification requires a separate live input review. |
| Live ability | Unknown validated travel times, safe field use of entrances, current physical inventory and staff, nonoverlapping demand measurements, observation reliability and local gauge impact mapping. Regional exercise preparation is restricted to exercise incidents. |

Use the incident's **Robert sector · regional setup and readiness** control. CSV uses the supplied six columns, one row per quantity. GeoJSON supplies site-specific values at the fixed staging nodes. Importing a point at an unrelated road or in transposed coordinate order is rejected. The snapshot records the applied values, units, source dates and scenario. Each ranked regional run displays both recommendations, their per-world losses and costs, and eight one-input comparisons at 75% and 125%. The bounds were specified by the exercise designer. Only the operational v1 alternatives can be approved.

## Frozen evaluation

Commit d580a5f froze the package, source hashes, three scripts, nine input settings, evaluator, objectives and comparator rule before measurement. Reproduce from the repository root with PYTHONPATH=services/engine/src and the locked environment using `uv run --project services/engine --frozen python evaluation/robert_comparison.py /tmp/robert-results.json`. Compare the output bytes with evaluation/evidence/robert-v1-results.json. Each policy saw the same initial uncertainty, resources and one paid observation opportunity. All 54 script/setting/world combinations count, including both labels in the clear scenario. Stress totals and arithmetic mean coverage describe this design, not the frequency of physical events.

| Policy | Total unmet people-hours | Mean deadline coverage | Total inspection crew-seconds | Operating cost units |
|---|---:|---:|---:|---:|
| Immediate robust | 430.000 | 31.67% | 0 | 108 |
| Time-aware greedy | 356.967 | 47.50% | 1,766 | 153 |
| Broad inspection | 356.967 | 47.50% | 5,298 | 189 |
| Targeted inspection | 356.967 | 47.50% | 3,532 | 171 |
| Operational v1 | 430.000 | 31.67% | 0 | 108 |
| Alternative leximax | 337.367 | 63.33% | 3,532 | 171 |

Three adaptive comparators tied on aggregate loss. The frozen name tie-break selects broad inspection. V1 had 45 ties and nine losses, or 20.46% higher loss. Leximax had nine wins and 45 ties, or 5.49% lower loss. Both missed the 15% gate. All searches completed and the independent checker found zero crew, stock or forbidden-traversal violations. Immediate robust dispatch equaled v1 throughout and equaled leximax in the clear scenario.

In the nominal sustained-closure case, v1 waits at cost zero. Either world then loses 13.333 people-hours. Leximax pays for inspection, releasing the result at second 98. If clear, the second crew delivers and loss falls to 4.733 people-hours at total cost four. If closed, loss stays 13.333 at cost one. In the temporary scenario v1 can dispatch on the common delayed route and leximax can condition departure on inspection. With a known clear crossing both deliver without inspection. Within each script, changing travel, observation duration, demand or capacity individually by the declared bounds left the recommended crew/action branches stable. Actual timing and service quantities can still change. Neither this exercise nor the earlier synthetic confirmation establishes field efficacy.

[Full results](../../evaluation/evidence/robert-v1-results.json) · [Original package and source checksums](manifest.json) · [Practitioner briefing](../../evaluation/study/robert-briefing.md)

The compressed NOAA metadata and stageflow responses in nwps-replay reproduce the original hashes in gauge.json. The replay command verifies both hashes before committing source items, uses the same station and series parser as online collection, and labels the feed historical. It does not advance the live station feed. On a machine with the scoped ingestor DSN in its secret environment, run:

```sh
python -m setu.ingestion "$SETU_EXERCISE_ORG" nwps-replay regions/robert-v1
python -m setu.ingestion "$SETU_EXERCISE_ORG" nwps ROBL1
python -m setu.ingestion "$SETU_EXERCISE_ORG" gdacs-live
```

The NWPS station covers the gauge, GDACS covers global discovery and neither implies local road closure. The GFM mask is from the archived acquisition described in the manifest. A live scene requires a new bounded region-overlap and mask check. Source watch displays observation/issuance and collection times separately. Free staging uses deliberate collections; pressing refresh reads the saved records. [NOAA NWPS API](https://water.noaa.gov/about/api) · [GFM product documentation](https://extwiki.eodc.eu/GFM)
