# SETU disaster-response workspace

Developed by **Sarseej Shrestha and Raman**, Computer Science students at Southeastern Louisiana University.

Open `/operations` for the authenticated incident, evidence, policy comparison, field, handover and recovery workflow. The [release runbook](docs/vault/07-Operations/01-Release-Runbook.md) describes installation, local verification and deployment preparation. The original offline presentation exercise remains available at `/`.

[Commander and field quick start](deploy/staging/HACKATHON.md) · [Pilot completion matrix](docs/vault/06-Validation/04-Pilot-Completion.md)

## Original presentation exercise

SETU (सेतु, “bridge” in Nepali) is a locally runnable infrastructure resilience planning prototype for a Southeastern Louisiana University student team’s 2026 Nexus Louisiana Technology Cup demonstration.

Explore flood exposure, change infrastructure status, inspect community access, and optimize repairs across one shared graph. The core uses spatial geometry, graph algorithms, and exact constrained optimization. It does not contain a trained predictive machine-learning model.

## Run locally

Use macOS with Node.js 22.12+ (Node 24 LTS recommended) and npm. Node 23.10.0 was used for this build.

```sh
cd /Users/userselu/Downloads/SETU/setu-prototype
npm install
npm run dev
```

Open the URL Vite prints, normally `http://127.0.0.1:5173`. If that port is occupied Vite may choose another. No account, API key, database, remote font, or map tile service is required. Installation normally requires npm registry access. After installation the complete demonstration runs without internet access while the local server is running.

```sh
npm test                 # analytical unit tests
npm run build            # TypeScript check and production build
npm run preview          # serve the built application
npm run test:e2e         # running dev server required; Chromium required
```

For browser checks, install Chromium with `npx playwright install chromium` if needed. The check uses a standard Playwright browser unless `CHROMIUM_PATH` is supplied. It also detects the Chromium installation already available on the development Mac. `SETU_URL` overrides the test target (default `http://127.0.0.1:5173`).

## Demonstrate

Click **Run Disaster Simulation** and advance through eight steps. Previous and step indicators permit rehearsal. Reset restores normal conditions and the original $300k planning budget. The demo advances manually, allowing narration at your own pace. See [DEMO_GUIDE.md](DEMO_GUIDE.md).

- **Overview:** calculated metrics, interactive network, recovery chart and JSON report export.
- **Anticipate:** adjust flood severity; geometric intersection calculates exposed roads and bridges.
- **Respond:** click any road or bridge and mark it operational, closed, or uncertain. Inspect community access and calculate alternative paths. Add session-local simulated incidents with evidence notes and verification status.
- **Recover:** enter a budget in thousands of USD, run exact search, compare a severity-first baseline, and apply a plan or individual repair. Applied repairs consume the remaining budget.
- **About SETU:** implemented capabilities, data provenance, limits and research roadmap.

## Scenarios and integrity

Both the Hammond/Tangipahoa, Louisiana scenario and the Nepal monsoon-inspired scenario contain 10 communities, 2 medical hubs, 2 shelters/supply hubs, 21 roads, 5 bridges and 6 predefined disruptions. Both reuse the same computational engine. The Nepal network intentionally shares the same topology to demonstrate regional portability; it is not a separately surveyed network.

All road geometry, facilities, population values, travel weights, repair estimates and hazard boundaries are synthetic. Geographic coordinates are illustrative regional placements. A small OpenStreetMap Overpass extract was attempted during development but DNS/network access failed; no OSM data is bundled and there is no historical event dataset. The map is a local SVG schematic with interactive roads, nodes and zoom controls. It prioritizes reliable offline presentation over a surveyed basemap.

The JSON export contains current infrastructure status, computed metrics, incident notes and a candidate planning result; it is a portable exercise report. Application state lives in memory and resets on reload; incidents are not stored on a server. No operational navigation or dispatch use is supported.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the objective function and algorithms and [LIMITATIONS.md](LIMITATIONS.md) for assumptions and planned capabilities. Genuine running-app screenshots can be generated into `demo-assets/` with the browser check. See its README for capture instructions and the current verification limit.

## Readability and demonstration verification

The dashboard uses shared semantic text, surface, status, control-border and focus tokens. Small dashboard labels are at least 11px; main controls and planner text increase to 12px on desktop. Closed, uncertain and exposed roads use distinct line patterns; status controls expose their selected state, community names are keyboard-operable, and the budget field has a visible focus indicator.

The recording workflow uses headless Chromium, a recording-only pointer overlay, and reserved chapter captions. It rehearses actual bridge closures, hospital routes, incident evidence, two budget-constrained optimizations, baseline comparison and applied restoration. See [DEMO_GUIDE.md](DEMO_GUIDE.md) for commands and outputs.

Unit/DOM tests cover analytical results, the guided lifecycle, manual closure/route consequences, budget comparisons, cursor events, missing-control failures and WCAG palette calculations. The TypeScript/production build is also checked. Browser QA adds rendered contrast and screenshots at 1920×1080 and 1440×900 for every module and both regional scenarios.

Local Chromium passed both regional exercises, the 390 px layout check, 20 contrast audits and the recording rehearsal on November 29. Screenshots and the contrast report are written under `demo-assets/.qa/`. MP4 export and production service-worker reload have separate verification requirements.

## December engineering work

Open [the project vault](docs/vault/00-Home.md) for task dependencies and acceptance evidence. Run `python3 docs/vault/validate_vault.py` to check its integrity. See [CONTRIBUTING.md](CONTRIBUTING.md) for local verification.

The water-accounting reference uses Python 3.13 or 3.14 and uv (verified with 0.13.10). From the repository root:

```sh
export PYTHONPATH=services/engine/src
uv run --project services/engine --frozen pytest -q evaluation
uv run --project services/engine --frozen python services/engine/export_schema.py | diff - contracts/schema/water-reference.v1.json
```

The fixture supplies reachable service intervals and an exercise consumption rate. Its result measures modeled unmet people-hours. It does not authorize movement or record actual deliveries.

## Incident workspace

Open `/operations` for authenticated incident reads and creation. The existing exercise dashboard runs at `/`. Configure the two public browser variables listed in [.env.example](.env.example) before starting Vite. Provision organization membership through a trusted database administrator.

For isolated local development, start Docker and run `supabase start` from this repository (verified CLI 3.4.0), then `supabase migration up --local`. Use the local API URL and publishable key. Keep admin credentials outside Vite. With Playwright Chromium installed, run `node supabase/tests/tenant-workflow.mjs` to exercise two actual Auth accounts, RLS, concurrent requests, tenant constraints, browser creation and reload. The check creates fresh local test accounts and organizations. Set `CHROMIUM_PATH` when using an existing Chromium executable. Run `npm run contracts:check` with uv on PATH to verify operational schema and declaration drift.

Run the bounded planner on the checked-in exercise from the repository root:

```sh
PYTHONPATH=services/engine/src uv run --project services/engine --frozen python -m setu.planner < tests/fixtures/reference/parallel-access.json
```

The response contains ranked common commands, observation-conditioned follow-ups, exact scenario scores, search status and the count of policies evaluated. The [planner specification](docs/vault/03-Architecture/03-Planner-Specification.md) records the supported menu and service assumptions.

Collect GDACS and NWPS into PostgreSQL with a database login granted membership in `setu_ingestor` and an administrator-created `ingestion_scopes(principal, organization_id)` row. Supply its connection string as `SETU_INGEST_DSN` in the worker environment. Example invocations, with `PYTHONPATH=services/engine/src` exported:

```sh
uv run --project services/engine --frozen python -m setu.ingestion "$ORG_ID" gdacs 2023-10-10 2023-10-11 --mode historical
uv run --project services/engine --frozen python -m setu.ingestion "$ORG_ID" nwps ROBL1
```

Each collection stores original bytes by hash and publishes revisions atomically. Source watch reads tenant-scoped state. The live opt-in test `uv run --project services/engine --frozen python supabase/tests/source_feeds.py` checks real pagination, repeat collection, station metadata, forecast issuance and rollback after collection failure.

Reproduce the historical Tangipahoa GFM evidence window with the engine environment:

```sh
PYTHONPATH=services/engine/src uv run --project services/engine --frozen python -m setu.geospatial ENSEMBLE_FLOOD_20240227T000235_VV_NA020M_E087N024T3 -90.365 30.500 -90.360 30.505
```

Add `--publish-org "$ORG_ID"` with a scoped ingestion login to archive the source assets and publish the result for review. No automatic road restriction is produced.

To enable the bounded exercise for coordinators, install its validated template once using a trusted database connection:

```sh
PYTHONPATH=services/engine/src uv run --project services/engine --frozen python -m setu.worker.install_exercise tests/fixtures/reference/parallel-access.json
```

Supply `SETU_ADMIN_DSN` for that setup command. Start the persistent process with `PYTHONPATH=services/engine/src uv run --project services/engine --frozen python -m setu.worker`. Its separate `SETU_WORKER_DSN` must identify a login with the `setu_solver` role and one provisioned row per authorized organization in `ingestion_scopes`. Snapshots pin a digest of the running engine files. At `/operations`, review evidence, prepare an exercise, choose the deadline, target and crews, request a solve, then approve a specific policy. Source-backed regional forecasts and roads retain their own capability flags.

For verification and deployment, follow the [release runbook](docs/vault/07-Operations/01-Release-Runbook.md). The worker can poll configured GDACS and NWPS sources while processing solve leases. The [frozen comparison](evaluation/evidence/policy-comparison.md) publishes all measured outcomes. Both bundled [regional road packs](regions/README.md) explicitly flag unavailable service data.

The [Robert regional exercise](regions/robert-v1/README.md) runs in the incident workspace. It includes attributed geography, operator setup, both objective recommendations, sensitivity checks, a matched handover reset and the frozen geographic comparison. Exercise coordinators can select either versioned objective before solving and approving. V1 remains the default. See the [AMD64 staging specification](deploy/staging/README.md) for the current migration head, preflight, smoke and rollback commands.
