---
id: SETU-020
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 4
actual_hours: null
dependencies: ["SETU-012", "SETU-013"]
branch: test/s20-restore-drill
target: 2026-12-15
commits: ["600a893"]
evidence: ["Isolated restore, hash checks and deterministic replay passed. Production browser confirmed queued work survived shell upgrade."]
---
# SETU-020 · Backup restore and upgrade drill

## Scope and acceptance

Restore database and referenced artifacts in isolation and measure recovery time and loss window.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected backup restore and upgrade drill modules.
- [x] Restore database and referenced artifacts in isolation and measure recovery time and loss window.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-012]], [[SETU-013]]. Track changes in [[03-Task-Register]].
