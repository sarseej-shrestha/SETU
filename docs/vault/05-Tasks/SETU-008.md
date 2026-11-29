---
id: SETU-008
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 4
actual_hours: null
dependencies: ["SETU-001"]
branch: feat/s08-source-adapters
target: 2026-12-05
commits: ["6274f24"]
evidence: ["Retrieved official data through scoped PostgreSQL login. Verified six paginated revision identities, repeat collection, station issuance and last-valid retention after integration."]
---
# SETU-008 · GDACS and NWPS adapters

## Scope and acceptance

Replay attributed provider revisions, pagination, forecast issuance and stale-cache behavior.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected gdacs and nwps adapters modules.
- [x] Replay attributed provider revisions, pagination, forecast issuance and stale-cache behavior.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-001]]. Track changes in [[03-Task-Register]].
