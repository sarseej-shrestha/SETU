---
id: SETU-001
status: done
priority: release
owner: Sarseej
reviewer: Raman
estimated_hours: 4
actual_hours: null
dependencies: ["SETU-000"]
branch: feat/s01-domain-contracts
target: 2026-12-01
commits: ["64a890c"]
evidence: ["Generated schema and TS drift check, 14 Python and 50 frontend tests passed. Integration drift check passed."]
---
# SETU-001 · Versioned domain contracts

## Scope and acceptance

Validate UTC precision, scaled units, tenant keys and immutable solve inputs across Python and TypeScript.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected versioned domain contracts modules.
- [x] Validate UTC precision, scaled units, tenant keys and immutable solve inputs across Python and TypeScript.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-000]]. Track changes in [[03-Task-Register]].
