---
id: SETU-012
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 6
actual_hours: null
dependencies: ["SETU-011", "SETU-007"]
branch: feat/s12-approval-jobs
target: 2026-12-09
commits: ["d79100d"]
evidence: ["Real local database tests passed before and after integration. Includes observed branch guard, stale lease, stock rollback and approval race."]
---
# SETU-012 · Atomic approval and durable jobs

## Scope and acceptance

Race approvals and expired leases. Verify rollback, idempotency, stock and fenced publication.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected atomic approval and durable jobs modules.
- [x] Race approvals and expired leases. Verify rollback, idempotency, stock and fenced publication.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-011]], [[SETU-007]]. Track changes in [[03-Task-Register]].
