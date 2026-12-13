# SETU field atlas

Sarseej Shrestha and Raman. The baseline captures of Melamchi show source watch above the active incident, policy branches in uninterrupted paragraphs, and assignment transitions visually indistinguishable from historical notes.

## Design specification

Use a paper-colored work surface, ink headings, forest controls, ruled ledgers and a restrained bridge mark. Keep amber for attention and red for rejected work. Serif incident names and section headings establish hierarchy. Use system sans for controls and tabular figures for quantities. Use 4, 8, 12, 16, 24 and 32 px spacing, with generous section breaks.

Keep a desktop incident index beside the active record. Place the incident and next action above the situation map, with selectable location details. Align policy outcomes by world and observation. Keep source monitoring, past runs and export metadata reachable without placing them before the active job. Use a single column at phone widths, prioritizing the assigned work. Use flow-positioned controls so the keyboard cannot cover a fixed action bar.

Use visible focus outlines, native labeled controls, explicit units and text status alongside color. Reading a cached snapshot, queuing a field report, server acceptance and commander review must remain distinct. Preserve every existing command, revision guard and role check.

## Screen comparisons

| Surface | Before | Field atlas |
|---|---|---|
| Commander, 1440 × 960 | [Incident workspace](before-commander.png) | [Incident desk](after-commander.png) |
| Decisions, same stored Melamchi policies | [Previous comparison](before-decisions.png) | [Departure choices and outcomes](after-decisions.png) |
| Field, 390 × 844 | [Assignment list](before-field.png) | [Selected assignment](after-field.png) |
| Import and stock | | [Validated map and sources](after-preview.png) · [Physical balance and carrying limits](after-resources.png) |

The paired screens use one existing isolated exercise, viewed without changing its records. The 1,500 mL consumption is a recorded exercise outcome. The proposed 5 L load, 6 L carrying limit and service requirement are scenario inputs.

## Release check and rollback

Run the existing local tenant workflow with `--pilot --corridor --regional --alternative --staging-smoke --upgrade`. The browser checks exercise both roles, validate the mapped import, and inspect each displayed stock balance. On public staging use the scoped staging environment with `node deploy/staging/corridor.mjs`, `node deploy/staging/pilot.mjs` and `node deploy/staging/pilot-offline.mjs`. Each creates a fresh isolated exercise.

For frontend rollback, redeploy frontend commit `bfd5d3f59892a30424ddbbb55acb16dcef44cecf` on service `srv-dcah3e5g1s2s73b3la6g`. Close all SETU tabs and reopen the public origin to allow the waiting service worker to activate. Preserve local site data so pending reports survive. The deployment requires no planner or migration change.
