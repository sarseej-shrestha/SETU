---
id: SETU-018
status: done
priority: release
owner: Sarseej
reviewer: Raman
estimated_hours: 4
actual_hours: null
dependencies: ["SETU-012", "SETU-013", "SETU-014"]
branch: test/s18-performance-recovery
target: 2026-12-11
commits: ["1dc6d0a"]
evidence: ["24 local monitored worker requests: p95 1.005 s solve, 1.009 s accepted-to-ranked. Five in-process envelope probes p95 0.372 s. Lease recovery suite passed."]
---
# SETU-018 · Performance and worker fault checks

## Scope and acceptance

Measure p95 solve and evidence latency with restart, expiry and duplicate requests.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected performance and worker fault checks modules.
- [x] Measure p95 solve and evidence latency with restart, expiry and duplicate requests.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-012]], [[SETU-013]], [[SETU-014]]. Track changes in [[03-Task-Register]].
