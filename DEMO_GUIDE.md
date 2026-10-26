# SETU demonstration

The recorded walkthrough follows **before → during → after** using the real Louisiana application. It targets approximately 140 seconds, with most time devoted to recovery. It is silent and uses chapter captions; all data remains labeled synthetic.

| Time      | Visible operation and consequence                                                                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–10 s    | SETU — Predict. Protect. Recover. Normal dashboard, Louisiana context, ten communities with both essential services.                                                                                       |
| 10–25 s   | Anticipate: increase flood severity from 5% to 100%. Check that geometric exposure increases without automatically closing roads.                                                                          |
| 25–47 s   | Respond: apply six predefined impact closures. Inspect North river bridge, reopen it and calculate its hospital route. Close it manually; verify the route becomes unreachable and service coverage falls. |
| 47–64 s   | Record a simulated incident with evidence. Inspect the ten-community access matrix; validate medical and shelter access independently.                                                                     |
| 64–85 s   | Recover: review all six repair candidates. Set $150k, run exact optimization, and examine the baseline comparison.                                                                                         |
| 85–103 s  | Increase to $300k and rerun. Inspect recommended repairs, cost, budget remaining, and severity-first baseline.                                                                                             |
| 103–116 s | Apply the recommended combination. Verify actual graph improvement and $60k remaining. Some closed infrastructure remains; full service access does not require every road to reopen.                      |
| 116–140 s | Overview: compare calculated exercise checkpoints. Return to the restored dashboard and clean SETU closing caption.                                                                                        |

Captions occupy a reserved strip above the app. A pale pointer follows actual browser mouse coordinates, eases into controls, hovers, and pulses on real pointerdown events. It is injected only into rehearsal/recording pages. Missing controls and mismatched graph results fail the run.

## Record from macOS Terminal

Install dependencies and Chromium once if needed. FFmpeg and FFprobe must be on PATH.

```sh
cd /Users/userselu/Downloads/SETU/setu-prototype
npm install
npx playwright install chromium
npm run demo:record
```

The recorder checks the default server and reuses it if it identifies as SETU; otherwise it starts Vite once. `SETU_URL=http://127.0.0.1:5174 npm run demo:record` targets another running instance. An unavailable explicit URL fails rather than starting an unrelated server. `CHROMIUM_PATH` selects a browser executable; headless Chromium is always used.

For a production-build capture without TCP listening:

```sh
npm run build
SETU_BUNDLED=1 npm run demo:record
```

This mode fulfills Chromium requests with the unchanged `dist/` files. It runs the same React UI, data, graph calculations, and controls. It still requires permission to launch Chromium.

Rehearse without recording:

```sh
SETU_BUNDLED=1 npm run demo:record -- --rehearse
```

Run the complete browser smoke test, 1920×1080 and 1440×900 visual captures, rendered text contrast checks, both regional scenarios, and recording rehearsal:

```sh
npm run build
node scripts/browser-check.mjs --bundled
```

Without `--bundled`, `npm run test:e2e` uses or starts the local server. Browser QA captures go to `demo-assets/.qa/`, separate from final recording screenshots.

## Outputs and review

Final assets are promoted from a staging directory only after successful rehearsal, recording assertions, H.264 conversion, resolution/duration/30 FPS validation, full-frame decoding, and encoded cursor-region pixel checks. The recorder extracts checkpoint frames for visual review; their locations are stored in `SETU-Nexus-Demo-verification.json`. Review those frames and the complete MP4 before competition submission. Automated contrast checks cover rendered text, input values and placeholders; translucent SVG flood backing uses a conservative reference color. They do not replace visual review or a complete accessibility certification.

Outputs: `demo-assets/SETU-Nexus-Demo.mp4`, source WebM, verification JSON, and `01-dashboard.png` through `05-results.png`. Media is ignored by Git. Failures retain staging diagnostics and leave existing final outputs untouched; an old MP4 or verification file does not prove that the latest run succeeded.

The interactive eight-step **Run Disaster Simulation** remains available independently. Previous and progress controls reconstruct exercise snapshots. Free exploration demonstrates manual status changes, routes, incidents, and resource decisions; navigating the eight steps deliberately reconstructs their predefined state.

## Current verification limit

In this change session, TCP binding failed with `EPERM`, and the headless recording and browser audit were denied Chromium launch (`SIGABRT` / process permission errors). The browser rehearsal, new screenshots, and new MP4 were therefore **not produced or verified**. Existing untracked media predates these changes and was preserved, with an additional backup at `/private/tmp/setu-original-demo/`. Use the Terminal commands above to complete rendered QA and capture. Unit/DOM tests and the production build can run within the restricted environment.
