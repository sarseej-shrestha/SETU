# Pilot acceptance matrix

The starting release is 4edeebf. Render reported the public frontend at 747c7e6 and the planner at 261cde8. Sarseej Shrestha and Raman, Computer Science students at Southeastern Louisiana University, are the project developers.

| Starting status | Workflow and acceptance evidence |
| --- | --- |
| Implemented and verified | Authenticated exercise reset, objective-bound approval, reservations, delegation by identifier, field acknowledgment and printable handover. Public-origin offline retry and lease takeover have receipts in evaluation/evidence/hosted-exercise-20261207. |
| Implemented and verified | Regional source attribution, historical GFM window and NWPS observation, bounded water planning, independent evaluation and synthetic holdout results. See regions/robert-v1 and evaluation/evidence. |
| Implemented but insufficiently verified | Assignment completion and stock settlement exist in update_assignment. Verify from an assigned field session and cross-check physical stock and released reservations. |
| Missing at intake | Usable personnel selection, structured observation context and conflict links, incident recovery ownership and closure, frozen after-action export and an exercise workflow for refreshing stale planning inputs. Acceptance requires persisted results in the same incident, enforced roles and retry-safe writes. |
| External or human | Live readiness requires region-specific verified access, demand, staffing, stock and local impact mappings. Practitioner timing requires real participants. Free hosting is suitable for bounded exercises. |

[[01-Acceptance-Matrix]] · [[03-Evaluation-Protocol]]

## Acceptance results

| Status | Gate and evidence |
| --- | --- |
| Implemented and verified locally | Two signed-in roles moved one new incident from conflicting located field reports to review, reassessment, approval, field execution, resource settlement, recovery and immutable export at revision 23. Closure rejected outstanding work and subsequent incident writes. The second solve retained the committed crew and used the remaining 8,000 mL. [Lifecycle receipt](../../../evaluation/evidence/pilot-lifecycle/local.json) |
| Implemented and verified locally | Account isolation, command authorization, duplicate and changed retries, stale approvals, competing approvals, offline reload and production service-worker upgrade passed. Recovery used a separate database volume with 26 migrations and independently replayed 88 compatible solves. [Restore receipt](../../../evaluation/evidence/pilot-lifecycle/independent-restore.json) |
| Implemented and verified on existing staging database | One deliberate collection stored GDACS discovery and NOAA ROBL1 live-provider revisions and a separately hashed historical replay. Scheduled collection remains off. GFM remains a dated regional mask. |
| Hosted verified · release 3461588 | On December 11, two signed-in browser profiles completed one Robert incident through evidence review, two hosted solves, objective-bound approval, personnel selection, acknowledgment, blocker and progress reports, stock reconciliation, reassessment, recovery, closure and JSON download. Both jobs ran on Render. In a separate exercise, an offline report survived reload and reauthentication, synchronized once, and invalidated a stored policy. [Hosted receipts](../../../evaluation/evidence/pilot-lifecycle/hosted-20261211.json) |
| Practitioner validated | No sessions recorded. The hosted checks were automated. Field-shift reliability, unaided operator errors and paired practitioner handover timing remain unmeasured. [Study protocol](../../../evaluation/study/protocol.md) |
| Missing for live use | Field-validated entrances, current service and demand data, a local gauge-to-road mapping and operational staffing arrangements. The regional exercise requires explicit assumptions. |
| Externally blocked | Recruit two independent practitioners and authorize their participation. Obtain district coordinator sign-off on source coverage, road access, water units, stock, staffing and a recovery/support owner before live dispatch. |

Reproducing the fixed synthetic confirmation set yielded identical per-trajectory losses and aggregate totals. V1 lost 27.556 modeled people-hours versus 26.716 for the selected adaptive baseline. Leximax lost 26.328. Both median paired changes were zero. The 15% target remains unmet. No evaluation cases or objective definitions changed.
