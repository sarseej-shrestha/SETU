---
id: SETU-018
status: in_progress
priority: release
owner: Sarseej
reviewer: Raman
estimated_hours: 4
actual_hours: null
dependencies: ["SETU-012", "SETU-013", "SETU-014"]
branch: test/s18-performance-recovery
target: 2026-12-11
commits: []
evidence: []
---
# SETU-018 · Performance and worker fault checks

## Scope and acceptance

Measure p95 solve and evidence latency with restart, expiry and duplicate requests.

## Implementation checklist

- [ ] Verify dependency evidence and inspect the affected performance and worker fault checks modules.
- [ ] Measure p95 solve and evidence latency with restart, expiry and duplicate requests.
- [ ] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-012]], [[SETU-013]], [[SETU-014]]. Track changes in [[03-Task-Register]].
