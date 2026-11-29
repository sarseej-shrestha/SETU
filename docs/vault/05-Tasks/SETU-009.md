---
id: SETU-009
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 6
actual_hours: null
dependencies: ["SETU-001", "SETU-008"]
branch: feat/s09-flood-evidence
target: 2026-12-05
commits: ["4bd2b1d"]
evidence: ["Real GFM masks at 20 m produced 680 valid and 14 eligible pixels. Repeated integration output matched checked evidence byte for byte."]
---
# SETU-009 · GFM regional raster evidence

## Scope and acceptance

Process an authorized overlapping scene with valid-data, exclusion and reference-water masks.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected gfm regional raster evidence modules.
- [x] Process an authorized overlapping scene with valid-data, exclusion and reference-water masks.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-001]], [[SETU-008]]. Track changes in [[03-Task-Register]].
