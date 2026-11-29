---
id: SETU-010
status: done
priority: release
owner: Raman
reviewer: Sarseej
estimated_hours: 8
actual_hours: null
dependencies: ["SETU-001", "SETU-004"]
branch: feat/s10-region-packs
target: 2026-12-05
commits: ["2523202"]
evidence: ["Same importer verified both real OSM sector packs. 39 tests passed. Missing service capacities and times are exposed by flags."]
---
# SETU-010 · Portable region packs

## Scope and acceptance

Import US and non-US districts using one importer and validate entrances, topology and provenance.

## Implementation checklist

- [x] Verify dependency evidence and inspect the affected portable region packs modules.
- [x] Import US and non-US districts using one importer and validate entrances, topology and provenance.
- [x] Review the staged diff, integrate locally and record the verification command and SHA.

## Handoff

Begin after [[SETU-001]], [[SETU-004]]. Track changes in [[03-Task-Register]].
