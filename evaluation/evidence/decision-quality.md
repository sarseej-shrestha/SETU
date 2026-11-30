# December decision quality and qualification

Candidate ba8fedf and its frozen artifacts remain the original comparison. Replaying evaluation/reproduce_frozen.sh reproduced 10.28167 joint versus 9.95556 baseline unmet people-hours. Those trajectories became development data once inspected. The baseline in both rounds was broad inspection, tied in aggregate with time-aware greedy and targeted inspection.

## Six original losses

At time zero both crossing trajectories were visible as possibilities. Crew a was free and crew b had the initial availability below. Both started at the depot, with 100 ml dispatch stock. No common initial delivery could reach an eligible entrance. In each of the six trajectories SETU waited throughout, with zero activated service. Broad inspection sent b four seconds to the gauge, then observed for 6–9 seconds. Crew a remained available until the observation. On the actionable label it traveled four seconds and spent five seconds setting up, transferring 60 ml. On the other label it stayed at the depot. No delivery ran out before the 60-second horizon. The conditional branch did not see the label before inspection completed.

| Family and realized world | Seed | b available | b observes until | a activates service | SETU / baseline unmet people-hours |
|---|---:|---:|---:|---:|---:|
| Correlated failures, east | 271 | 1 | 13 | 22 | .15000 / .05500 |
| Correlated failures, east | 541 | 1 | 11 | 20 | .16667 / .05556 |
| Correlated failures, east | 821 | 2 | 15 | 24 | .15000 / .06000 |
| Unsafe recovery, west | 271 | 1 | 13 | 22 | .15000 / .05500 |
| Unsafe recovery, west | 541 | 1 | 11 | 20 | .16667 / .05556 |
| Unsafe recovery, west | 821 | 2 | 15 | 24 | .15000 / .06000 |

In correlated failures both roads close in the opposite world. In unsafe recovery the other possible delivery ends at a location without certified safe stopping. Each search scored five complete policies, including the baseline's exact commands. Minimum deadline coverage was zero for every option. The two leading strategies tied on worst-world service loss. Objective water.v1 chose zero operating cost over a worst-branch cost of four. The independent accounting matched predicted scores for both selected policies on every traced trajectory. Neither search truncation, omitted immediate dispatch, a label leak nor mispriced inspection explains those losses. They show how a worst-world objective can leave achievable service unused in another world. The exercise does not calibrate the uncertainty set to physical road behavior.

The seed-271 parallel-inspection win came from preserving a crew and the shared lot for the larger village. Serving the southern site consumed enough dispatch stock to preclude that later delivery. In mid-traversal closure, observation-conditioned departure activated service at second 21 versus 27 for broad inspection. With a committed crew or an inconclusive report, the selected example policies tied on unmet service. The trace artifact includes every scored candidate and its full ranking, crew intervals, routes, compatible observation groups, predicted and realized scores, and interval water accounting for both decisions. Candidate indices are local to a run. [Decision traces](decision-traces.json)

## Correctness and alternative objective

An independent boundary defect omitted continuing a crew's existing commitment when its destination lacked certified waiting and its availability was at or beyond the horizon. No new waiting period occurs in that window. Command enumeration now retains the commitment. This defect did not cause the six losses. Regression tests exercise this boundary, feasible immediate dispatch, irrelevant inspection, independent scoring and the two losing families.

Operational snapshots continue using water.v1. The opt-in engine argument objective="water.leximax.v2" first applies the same coverage floor, fallback coverage and worst-case loss. It then minimizes the remaining sorted world losses before operating cost. For each world it takes the worst compatible observation. It assumes each distinct declared trajectory deserves consideration and the operator values additional achievable service before cost when worst-case performance ties. No probabilities, realized label or hidden world enter selection. Deploying this objective would require explicit operator adoption and snapshot versioning in the approval workflow.

## Confirmation

Commit 4c355fe froze the candidate generator, two named objectives, common feasible action menus, four adaptive comparison rules, scoring, seeds and aggregate comparator selection before confirmation. Eight fresh seeds changed traversal, topology, stocks, deadlines and observation durations across the original exercise families. Every policy received the same resources and possible observation at the same cost. Both worlds were realized for each valid request. This is a synthetic family-level replication with shared infrastructure and correlated cases. There is no geographically independent population sample.

| Split and objective | Joint / baseline unmet people-hours | Change in unmet service | Median paired change | Wins / ties / losses |
|---|---:|---:|---:|---:|
| Development v1 | 10.28167 / 9.95556 | 3.28% higher | 0 | 18 / 66 / 6 |
| Development leximax | 9.66889 / 9.95556 | 2.88% lower | 0 | 24 / 66 / 0 |
| Confirmation v1 | 27.55556 / 26.71556 | 3.14% higher | 0 | 34 / 188 / 18 |
| Confirmation leximax | 26.32806 / 26.71556 | 1.45% lower | 0 | 50 / 188 / 2 |

All 240 confirmation trajectories passed the frozen traversal, resource and stock checks. Eight missing-demand requests were rejected. All 240 objective searches completed within the declared menu. In-process confirmation p95 was 1.32 ms for v1 and 1.36 ms for leximax. Both objectives missed the 15% gate. Leximax's two losses both occurred in parallel inspection at seed 10007. It increased deadline coverage from 5/13 to 8/13 but added .00333 unmet people-hours in each realized world. The largest v1 loss was .10000 people-hours. [Full development results](decision-development.json) · [Full confirmation results](decision-confirmation.json)

| Confirmation family | v1 saved people-hours | Leximax saved people-hours | Leximax wins / ties / losses |
|---|---:|---:|---:|
| no_inspection_needed | 0.00000 | 0.00000 | 0 / 16 / 0 |
| irrelevant_inspection | 0.00000 | 0.00000 | 0 / 16 / 0 |
| parallel_inspection | 0.13861 | 0.13861 | 10 / 4 / 2 |
| inspection_too_slow | 0.00000 | 0.00000 | 0 / 16 / 0 |
| inconclusive | 0.00000 | 0.00000 | 0 / 16 / 0 |
| correlated_failures | -0.58361 | 0.02333 | 7 / 9 / 0 |
| mid_traversal_closure | 0.14306 | 0.15556 | 12 / 4 / 0 |
| unsafe_recovery | -0.58472 | 0.02333 | 7 / 9 / 0 |
| inaccessible_depot | 0.00000 | 0.00000 | 0 / 16 / 0 |
| exhausted_stock | 0.00000 | 0.00000 | 0 / 16 / 0 |
| committed_crew | 0.00000 | 0.00000 | 0 / 16 / 0 |
| delayed_forecast | 0.00000 | 0.00000 | 0 / 16 / 0 |
| disconnected | 0.00000 | 0.00000 | 0 / 16 / 0 |
| duplicate_out_of_order | 0.04667 | 0.04667 | 14 / 2 / 0 |
| simple_dispatch_wins | 0.00000 | 0.00000 | 0 / 16 / 0 |

## Release measurements and data coverage

On Apple M4 Max arm64, Python 3.13.9, 52 sequential authenticated requests exercised two crews, six responses, one inspection, three access groups, eight worlds, four observable labels, eight paths for one origin/destination pair and a twelve-hour horizon. Every search scored 4,959 policies and completed. The first request after worker process launch took 0.541 s including 0.108 s in queue. The remaining 51 requests reused the process. Database and filesystem caches were warm. Rank 50 of 52 sorted samples gave p95 1.430 s from compare request to ranked result, 1.432 s from accepted review to ranked result and 0.983 s in queue. Queue time is database claim time minus first due time, for single-attempt jobs. This measures one compact synthetic district without contention. It does not establish latency for larger graphs, long routes, simultaneous operators or cold host startup. [Individual measurements](decision-latency.json)

An independently configured Supabase project on separate Docker storage applied all 15 migrations. The drill verified the original candidate archive by SHA-256 before restoring it, checked the migration ledger, row counts, provider artifact hashes and policy hashes, and reproduced the complete result of the one compatible saved run with its historical engine. Database restore and replay validation took 0.705 s, excluding stack provisioning and browser tests. The original backup cutoff was 02:28:40 UTC on November 30. This drill exercised a retained point-in-time archive. Its verified data window ends at that cutoff. No external storage objects were referenced. A separate Auth, REST and gateway against the restored database passed the two-account production workflow, tenant isolation, queue replay and expired-access/revoked-refresh reauthentication. [Recovery record](independent-recovery.json)

| Source | Production-path verification | Remaining limitation |
|---|---|---|
| GDACS | Real HTTP pages, six persisted revisions, idempotent repeat and payload identities | Historical query for repeatable coverage. No continuously hosted collector was observed. |
| NOAA NWPS | ROBL1 metadata, observed and forecast issuance series persisted. A source failure retained the last valid data and updated health. | Local gauge-to-road impact mapping unavailable. No forecast-derived closures are authorized. |
| OSM roads | Same checksummed importer read 13 nodes / 20 directed edges in Robert and 424 / 836 in Melamchi. Source dates, original XML hashes and ODbL attribution are in the packs. | Three and six components respectively. Surveyed travel times, demand and staffed water capacity absent in both packs. |
| Copernicus GFM | Historical scene downloaded again. All three raster hashes and original window summary matched. At 20 m resolution, 680 valid pixels intersected the area, 14 survived masks and zero showed flood. | One Louisiana window. Water exposure requires review. No road status inferred. |
| Exercise | Known crew capabilities, water demand rate, site throughput, stocks, inspection reliability and crossing trajectories make the workflow executable. | These fixtures cannot enable live district dispatch or establish a district-level effect. |

Hosted verification requires an authorized static-host destination, Supabase project and migration authority, a worker registry and persistent container target, plus organization-scoped solver and ingestion logins. Use the existing release runbook for provisioning and rollback. There is no configured Git remote for publishing this branch. Practitioner handover timing and real operating follow-up are outstanding.

## Reproduction

Run from the repository root with the frozen Python environment. Set PYTHONPATH=services/engine/src:evaluation. The evidence record uses confirmation code at 4c355fe. The checked-out release also includes static annotations and formatting changes. Replaying the frozen traces produced identical bytes, and the confirmation replay matched every non-timing field.

- Historical results: run evaluation/reproduce_frozen.sh with a new output path. For historical traces, extract commit 5e01018 with git archive into a temporary directory, set PYTHONPATH to its evaluation and services/engine/src directories, then run Python with -P on evaluation/trace_decisions.py and the reproduced JSON.
- Development and confirmation: run python evaluation/decision_comparison.py development /tmp/development.json and python evaluation/decision_comparison.py confirmation /tmp/confirmation.json. Timing is host-dependent.
- Independent stack: run python supabase/tests/qualification_stack.py with a new directory outside the checkout. The script needs free 5632x ports and the local Supabase CLI. Configure the isolated stack path as STACK. Keep config.private and logs outside Git.
- Worker sample: run python supabase/tests/measure_worker.py --envelope --stack-config "$STACK/config.private" --trials 52 --output /tmp/latency.json. This uses the isolated project's exercise template.
- Restore: install the candidate-restore.json archive in the private recovery location from the recovery runbook. Set PYTHONPATH to the db58b5c checkout's services/engine/src for the restore command only. Run python supabase/tests/independent_restore.py "$STACK" evaluation/evidence/candidate-restore.json /tmp/recovery.json. Restore checks the archive and historical engine digest before creating a uniquely named database. With the normal current engine path and SETU_WORKER_IMAGE unset, run python supabase/tests/restored_browser.py --stack "$STACK" --report /tmp/recovery.json, then repeat with --expired-session. Stop only the isolated stack using supabase stop --workdir "$STACK".
