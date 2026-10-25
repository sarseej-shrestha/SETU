# Genuine screenshot capture

No screenshots were generated in the development session: the execution sandbox denied both local TCP listening (`EPERM`) and Chromium launch (`SIGABRT`). The production build and DOM-based interaction tests passed, but these do not verify browser appearance. No replacement images have been fabricated.

Outside that sandbox, run:

```sh
npm run dev
# In another terminal in this project:
npm run test:e2e
```

With Chromium available, the script captures the running app at 1600×1100:

1. `01-dashboard.png` — reset Overview.
2. `02-anticipate.png` — guided Emerging threat.
3. `03-respond.png` — guided Connectivity analysis.
4. `04-recover.png` — guided Restoration optimization.

To use a different running port, set `SETU_URL`. To use an installed Chromium executable, set `CHROMIUM_PATH`. Otherwise run `npx playwright install chromium` once with network access.

Manual alternative: open the corresponding views, capture the actual application with the macOS screenshot utility, and save with the filenames above. The guide in `DEMO_GUIDE.md` explains the sequence. Use a laptop width of at least 1440 pixels for the recording.

## Automated 105-second video

```sh
npm run demo:record
```

This command starts Vite on port 5173, launches a **visible** Chromium window at a 1920×1080 viewport, and rehearses all demonstration interactions before enabling video recording. Do not start a separate server first. If the application is already running, supply its address with `SETU_URL=http://127.0.0.1:5173 npm run demo:record` instead.

The recording uses deliberate pauses across dashboard introduction, geometric flood exposure, simulated closures, community access analysis, a $300k recovery budget, exact optimization and baseline comparison, actual plan application, and the before-and-after chart. Assertions compare visible values against the application’s graph and optimization engines. The video is silent; no narration or claims of predictive ML are added.

When a run succeeds, it writes:

- `SETU-Nexus-Demo.mp4`: H.264, 1920×1080, 90–120 seconds, optimized for playback.
- `SETU-Nexus-Demo.webm`: the original Playwright recording.
- `SETU-Nexus-Demo-verification.json`: measured duration, codec, resolution, decoded-frame check and successful workflow steps.
- `01-dashboard.png`, `02-anticipate.png`, `03-respond.png`, `04-recover.png`, `05-results.png`: genuine 1920×1080 viewport captures.

FFmpeg and FFprobe must be on PATH. The MP4 receives its final filename only after duration/resolution checks and decoding every frame successfully. That validation is not a substitute for a final human visual review before submission.

**Current execution result:** `npm run demo:record` was attempted, but the sandbox rejected TCP listening with `EPERM`. A separate visible Chromium launch also failed with macOS `Permission denied` and `SIGABRT`. The rehearsal, recording, screenshots and media verification have therefore not run successfully. No MP4 or substitute video was created. Run this workflow in an environment that permits local servers and browser launching.
