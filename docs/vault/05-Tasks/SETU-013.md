---
id: SETU-013
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 8
actual_hours: null
dependencies: ["SETU-011"]
branch: feat/s13-offline-field
target: 2026-12-09
commits: ["c925526"]
evidence: ["Production Chromium with service worker enabled passed offline reload, draft recovery, outbox acceptance, account switch and revoked membership checks after merge."]
---
# SETU-013 · Offline field workflow

## Scope and acceptance

Queue a report offline, reload, reconnect and verify one receipt with the production service worker.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected offline field workflow modules.
- [x] Queue a report offline, reload, reconnect and verify one receipt with the production service worker.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-011]]. Track changes in [[03-Task-Register]].
