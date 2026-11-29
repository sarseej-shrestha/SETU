---
id: SETU-012
status: in_progress
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 6
actual_hours: null
dependencies: ["SETU-011", "SETU-007"]
branch: feat/s12-approval-jobs
target: 2026-12-09
commits: []
evidence: []
---
# SETU-012 · Atomic approval and durable jobs

## Scope and acceptance

Race approvals and expired leases. Verify rollback, idempotency, stock and fenced publication.

## Implementation checklist

- [ ] Verify dependency evidence and inspect the affected atomic approval and durable jobs modules.
- [ ] Race approvals and expired leases. Verify rollback, idempotency, stock and fenced publication.
- [ ] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-011]], [[SETU-007]]. Track changes in [[03-Task-Register]].
