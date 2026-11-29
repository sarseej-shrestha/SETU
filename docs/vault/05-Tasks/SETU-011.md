---
id: SETU-011
status: in_progress
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 6
actual_hours: null
dependencies: ["SETU-001"]
branch: feat/s11-tenant-data
target: 2026-12-05
commits: []
evidence: []
---
# SETU-011 · Tenant database and authorization

## Scope and acceptance

Use two real accounts to verify RLS and cross-organization foreign-key rejection.

## Implementation checklist

- [ ] Verify dependency evidence and inspect the affected tenant database and authorization modules.
- [ ] Use two real accounts to verify RLS and cross-organization foreign-key rejection.
- [ ] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-001]]. Track changes in [[03-Task-Register]].
