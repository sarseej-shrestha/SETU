---
id: SETU-019
status: done
priority: release
owner: Sarseej
reviewer: Raman
estimated_hours: 6
actual_hours: null
dependencies: ["SETU-015", "SETU-016", "SETU-018", "SETU-020"]
branch: release/s19-verified-candidate
target: 2026-12-15
commits: ["db58b5c"]
evidence: ["Clean detached worktree scripts/verify-release.sh --local-stack exited 0. An empty stack applied 15 migrations. Restored two-account and expired-session browser checks exited 0. Recovery evidence a284f02. Local integration passed 39 Python tests."]
---
# SETU-019 · Release verification and package

## Scope and acceptance

Rebuild from a clean checkout and replay the two-account workflow against restored state.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected release verification and package modules.
- [x] Rebuild from a clean checkout and replay the two-account workflow against restored state.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-015]], [[SETU-016]], [[SETU-018]], [[SETU-020]]. Track changes in [[03-Task-Register]].
