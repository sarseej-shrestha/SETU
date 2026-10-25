# SETU — Predict. Protect. Recover.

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

Click **Run Disaster Simulation** and advance through eight steps. Previous and step indicators permit rehearsal. Reset restores normal conditions and the original $300k planning budget. The demo advances manually, allowing a 90-second narration without timer surprises. See [DEMO_GUIDE.md](DEMO_GUIDE.md).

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

## Verification in the development environment

`npm install` completed successfully, all 34 analytical and rendered-application tests passed, and the TypeScript/production build passed. The DOM interaction tests cover all eight guided steps, both regional scenarios, status changes, incident evidence, reset, and repair budget consumption. The default optimizer restores all 10 communities for $240k within a $300k budget.

The execution sandbox denied local TCP listening (`EPERM` on port 5173) and Chromium launch (`SIGABRT`). Consequently no running local URL, real-browser layout, browser-based offline workflow, or screenshots could be verified in that environment. `http://127.0.0.1:5173` is the configured startup target, not a verified running endpoint. Start the server in a normal terminal and run the included browser check before recording. All essential runtime data and assets are bundled; full browser offline verification remains pending.
