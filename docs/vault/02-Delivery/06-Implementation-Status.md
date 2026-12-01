# Implementation status

Candidate db58b5c is integrated locally on release/december-2026. The production build at /operations connects Watch, Incident, Compare, Field and Handover to Supabase and the persistent worker. Two authenticated accounts completed evidence review, solving, approval, crew and stock reservation, field acknowledgment, outcomes and printable handover on a labeled exercise. The worker image completed a leased solve.

Real GDACS and NWPS revisions persist with source health. Historical GFM exposure and road graphs for Robert and Melamchi are available. Live district dispatch requires locally verified travel times, demand and staffed water capacities. Gauge forecasts remain separate pending a sourced impact mapping.

The clean checkout and restored database checks passed. The frozen synthetic benchmark missed the modeled service improvement target. See [[01-Acceptance-Matrix]] and [[01-Release-Runbook]] for the measurements and reproduction commands.

[[SETU-017]] awaits authorized practitioner participation. [[SETU-021]] awaits actual operating work. Hosted promotion requires an identified destination, credentials and authorization. Founder availability and measured human hours remain unknown. [[03-Task-Register]] · [[01-Session-Log]]

## Decision-quality qualification

The original release evidence remains at ba8fedf. Diagnosis and confirmation freeze 4c355fe retain water.v1 for operational use and add an opt-in leximax objective for evaluation. On 240 fresh synthetic trajectories v1 produced 3.14% higher unmet service and leximax 1.45% lower unmet service than the strongest baseline. Both missed the competitive gate. The independent stack replayed the prior candidate archive and passed the production browser workflow. A 52-request local worker sample measured 1.430 s p95 for ranked plans. The [decision-quality report](../../../evaluation/evidence/decision-quality.md) contains every losing trace, family results, scopes and reproduction commands.

## Robert regional milestone

The local exercise is usable from Incident operations. Freeze d580a5f and results efd270c cover 54 trajectories grounded in mapped road topology. Demand, staffing, travel conditions and crossing trajectories remain exercise inputs. V1 had 20.46% more unmet people-hours than the strongest adaptive baseline; the optional objective had 5.49% fewer. V1 remains the approval default. The original synthetic confirmation and benchmarks are unchanged.

Candidate 3ad8413 passed 53 web tests, 44 Python tests, the production two-account browser flow and report recovery through shell upgrade. Fifty local requests with two concurrent callers on the 13-node, 20-edge district gave 1.074 s p95 from request to ranked result. An independent stack restored all 18 migrations and replayed 52 compatible saved results. No hosted deployment, practitioner timing or founder timing was observed. Next external dependency is an authorized staging project and runtime with a dedicated exercise tenant. See [[03-Regional-Deployment]] and the [regional results](../../../regions/robert-v1/README.md).

## Objective-aware approval

V1 remains the default. A coordinator can request a water.leximax.v2 solve for an exercise. The selected policy hash binds the objective, original snapshot, input revision, mode and engine. The assignment, audit event, printed handover and study packet carry its provenance. Choosing a different objective requires another server-ranked run. Cross-objective races and changed-evidence approvals are fenced. Historical v1 policies retain their original hashes. See d448536, f1f8c0e and 2db3f55.

The AMD64 worker with its pinned Rasterio native dependency (74b6651) executed the two-account local qualification. Independent replay verified seven v1 and fourteen leximax runs. The [staging specification](../../../deploy/staging/README.md) includes the deployable Compose definition and credential-safe preflight. A staging host, DNS name, Supabase project and explicit deployment authority are outstanding. The previous comparison results and human-study status stand.
