---
id: SETU-016
status: done
priority: release
owner: Sarseej
reviewer: Raman
estimated_hours: 8
actual_hours: null
dependencies: ["SETU-007", "SETU-010"]
branch: test/s16-policy-benchmark
target: 2026-12-11
commits: ["955841c"]
evidence: ["Frozen comparison reproduced 90 realized trajectories plus three invalid inputs. Results and miss against target published with geographic limitation."]
---
# SETU-016 · Frozen policy benchmark

## Scope and acceptance

Freeze case hashes and adaptive comparator rules before releasing hidden outcomes.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected frozen policy benchmark modules.
- [x] Freeze case hashes and adaptive comparator rules before releasing hidden outcomes.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-007]], [[SETU-010]]. Track changes in [[03-Task-Register]].
