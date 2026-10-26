# Local demonstration assets

Run `npm run demo:record` from the repository in a normal macOS Terminal. The workflow rehearses actual controls before recording headless Chromium with a visible pointer and chapter captions. See [the demonstration guide](../DEMO_GUIDE.md) for prerequisites, alternate targets, production-build mode, timing, and verification.

A successful run saves:

- `SETU-Nexus-Demo.mp4` — 1920×1080 H.264, 30 FPS, approximately 140 seconds.
- `SETU-Nexus-Demo.webm` — original browser capture.
- `SETU-Nexus-Demo-verification.json` — measured media metadata, interaction assertions, cursor coordinates and encoded-frame checks.
- `01-dashboard.png`, `02-anticipate.png`, `03-respond.png`, `04-recover.png`, `05-results.png` — real viewport screenshots from that recording.
- `.recording/<timestamp>/frames/` — representative encoded frames for visual review.

`node scripts/browser-check.mjs --bundled` checks the built app, both regions and 1920×1080 / 1440×900 layouts. It saves full-page review captures and `contrast-report.json` under `.qa/`.

Generated media and review directories are ignored by Git. Final recording assets are replaced only when all recording checks pass. Failure leaves existing files intact.

**This session:** the sandbox denied the local server bind and later headless Chromium launch. No updated video or screenshots were generated. Files already present before this task are preserved, are not evidence for the revised UI, and were additionally copied to `/private/tmp/setu-original-demo/`. Recording duration, visible cursor quality, rendered contrast and new screenshots remain pending a permitted browser run.
