# Implementation status

Candidate db58b5c is integrated locally on release/december-2026. The production build at /operations connects Watch, Incident, Compare, Field and Handover to Supabase and the persistent worker. Two authenticated accounts completed evidence review, solving, approval, crew and stock reservation, field acknowledgment, outcomes and printable handover on a labeled exercise. The worker image completed a leased solve.

Real GDACS and NWPS revisions persist with source health. Historical GFM exposure and road graphs for Robert and Melamchi are available. Live district dispatch requires locally verified travel times, demand and staffed water capacities. Gauge forecasts remain separate pending a sourced impact mapping.

The clean checkout and restored database checks passed. The frozen synthetic benchmark missed the modeled service improvement target. See [[01-Acceptance-Matrix]] and [[01-Release-Runbook]] for the measurements and reproduction commands.

[[SETU-017]] awaits authorized practitioner participation. [[SETU-021]] awaits actual operating work. Hosted promotion requires an identified destination, credentials and authorization. Founder availability and measured human hours remain unknown. [[03-Task-Register]] · [[01-Session-Log]]

## Decision-quality qualification

The original release evidence remains at ba8fedf. Diagnosis and confirmation freeze 4c355fe retain water.v1 for operational use and add an opt-in leximax objective for evaluation. On 240 fresh synthetic trajectories v1 produced 3.14% higher unmet service and leximax 1.45% lower unmet service than the strongest baseline. Both missed the competitive gate. The independent stack replayed the prior candidate archive and passed the production browser workflow. A 52-request local worker sample measured 1.430 s p95 for ranked plans. The [decision-quality report](../../../evaluation/evidence/decision-quality.md) contains every losing trace, family results, scopes and reproduction commands.
