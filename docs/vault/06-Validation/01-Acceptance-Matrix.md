# Acceptance matrix

| Gate | Local candidate evidence |
|---|---|
| Frozen installation and generation | Detached db58b5c, Node 24.22.3, Python 3.13.9. Schema drift, TypeScript, formatting, production build, 50 web tests, 39 Python tests, Ruff, mypy and vault checks passed. |
| Database installation and integrity | Fifteen ordered migrations applied to a fresh Supabase project. Tenant isolation, scoped references, competing approvals, rollback, stock consumption, superseded requests and lease takeover passed on the local stack. |
| Evidence | Real GDACS revisions and NOAA ROBL1 series persisted, with duplicate ingestion and last-valid retention checked. Historical GFM evidence and two regional topology imports have separate provenance. |
| Field and handover | Two authenticated accounts completed the browser workflow. A queued report survived production shell upgrade. Expired access plus revoked refresh required login before a single receipt was issued. |
| Recovery | A separate database on the same local cluster restored 41 solve runs. Artifact hashes, a compatible deterministic replay and the two-account browser workflow passed. Candidate measurements are in evaluation/evidence/candidate-restore.json. |
| Service and latency | Frozen synthetic comparison had zero checked trace violations over 90 trajectories. Joint unmet service was 3.28% higher than the strongest baseline. Prior 24-run local exercise measured p95 1.005 s solve and 1.009 s accepted-to-ranked. |
| External gates | Hosted release, geographic confirmation, practitioner timing and later operating evidence remain open. |

[[06-Implementation-Status]] · [[03-Evaluation-Protocol]] · [[01-Release-Runbook]]
