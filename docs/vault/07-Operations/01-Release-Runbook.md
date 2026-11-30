# December release candidate

The verified target is the isolated local Supabase stack plus the Vite production build and Python worker. The repository has no configured deployment remote or identified production host. Sarseej owns planner/release engineering and Raman owns data and operations under the task register. On-call availability is unconfirmed.

Candidate code db58b5c used local worker image ID sha256:7fc86f37e4ef11f6bfd2b5a179ee3e9e4a66e68107b040b2f146b13b2024da01. Recovery evidence a284f02 records the engine and archive hashes. See [[01-Acceptance-Matrix]].

## Install and verify

1. Use the Node version in .node-version, Python 3.13.9 and uv 0.13.10. Run `scripts/verify-release.sh` from a clean checkout. It performs frozen installs, generation drift checks, tests, types, lint, production build and vault checks.
2. Start Docker, install Supabase CLI 3.4.0 locally, and run `supabase start` and `supabase migration up --local`. For a smaller local stack retain PostgreSQL, Auth, REST and Kong. Install Playwright Chromium or configure CHROMIUM_PATH. Run `scripts/verify-release.sh --local-stack` for real sources, tenant authorization, stock/crew races, actual worker publication, browser handover and offline upgrade.
3. Build the worker with `docker build -t setu-worker:december-local services/engine`. To verify that exact local image in the browser workflow, set SETU_WORKER_IMAGE=setu-worker:december-local and run `node supabase/tests/tenant-workflow.mjs`. The harness starts an isolated, short-lived worker login. Only local test users and organizations are created.
4. Reproduce the historical performance comparison with `evaluation/reproduce_frozen.sh /tmp/setu-policy-results.json`. The script extracts the pinned evaluation commit. Compare non-timing fields against evaluation/evidence/frozen-policy-v1-results.json. Read all losses in evaluation/evidence/policy-comparison.md.
5. For restore, follow [[02-Recovery-Runbook]]. Once the drill has created its isolated database, run `PYTHONPATH=services/engine/src uv run --project services/engine --frozen python supabase/tests/restored_browser.py --report /tmp/setu-restore.json`. The harness creates local Auth, REST and gateway containers pointing to that database and removes those containers after verification. Add `--expired-session` for the short-lived signed-token and revoked-refresh drill.

## Hosted configuration

- Existing static host: serve dist/ over HTTPS, with /operations resolving to index.html. Build with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from that environment. Serve sw.js and index.html with revalidation. Application assets are fingerprinted. Review the build output for server credentials.
- Managed Supabase/PostGIS: take a verified pre-change backup. Apply the ordered migrations through 202611290015_superseded_requests.sql with a migration administrator. Provision organizations and Auth memberships through a trusted administrator. Keep the service-role key out of the browser.
- Persistent worker: publish the reviewed image to the authorized registry, record its digest and run one replica on the authorized container host. Use secret-manager-injected SETU_WORKER_DSN for a dedicated login granted setu_solver. Insert each authorized (principal, organization_id) into ingestion_scopes. The process uses short, fenced lease transactions, bounded retries and a dead-letter state. Monitor queue age, expired leases, failures and last successful collection. Review dead jobs before submitting a fresh solve.
- Provider collection: separately provision a login with setu_ingestor and organization scopes. Configure SETU_INGEST_DSN and SETU_FEEDS in the worker environment. SETU_FEEDS is a JSON array of organization UUID, provider (gdacs or nwps), interval_s and station for NWPS. The feed thread runs independently of solve polling. GFM collection uses the bounded, explicit scene import described in README.md.
- Regional inputs: import a checksummed region using the region CLI. Mapped roads alone cannot enable a live water solve. An authorized data owner supplies verified operating hours, entrances, nonoverlapping demand footprints, rate, actual resources and physical stock. Install a reviewed snapshot with `python -m setu.worker.import_inputs ORG INCIDENT REVISION PACK_JSON INPUT_JSON` under SETU_ADMIN_DSN. The input carries the planner payload, allocated_sites mapping, resource_bindings, lot_id, access_provenance, UTC planning_clock and valid_until. Confirmed restrictions use UUIDv5 of the region-version ID and regional edge ID. Refresh from observed state after revision changes. A changed payload cannot overwrite an existing revision.
- Exercise only: install the bundled water template with the command in README.md. The server permits exercise preparation only on exercise incidents. Store the image digest, engine digest, contract versions setu.v1 / snapshot.v1 / water-plan.v1, region checksums and source payload hashes with the deployment record.

## Promotion and rollback

Record the authorized host, migration version, tested commit, worker image digest, backup reference, support owner and limitations before promotion. Run the two-account smoke workflow on a designated exercise tenant. Verify the persistent worker, field offline reload and printable handover at the hosted origin. Roll the frontend and worker back together to the last verified compatible versions. Retain the original database and unsent reports. Use an isolated restore and exact snapshot replay before considering a data rollback.

[[06-Implementation-Status]] · [[01-Session-Log]]

For the Robert package and current migration head, use [[03-Regional-Deployment]].
