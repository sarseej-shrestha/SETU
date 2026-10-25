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
