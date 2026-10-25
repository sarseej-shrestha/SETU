import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const assets = path.join(root, "demo-assets");
const viewport = { width: 1920, height: 1080 };
const installedChrome =
  "/Users/userselu/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(installedChrome) ? installedChrome : undefined);
let server, browser;
const results = [];

function command(name, args) {
  const result = spawnSync(name, args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${name} failed: ${result.stderr}`);
  return result.stdout;
}
async function walkthrough(context, { record = false, target, expected }) {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(target, { waitUntil: "networkidle" });
  await page
    .getByRole("heading", { name: "A clearer path to resilience." })
    .waitFor();
  const started = Date.now();
  const metric = (label) =>
    page.locator(`[data-metric="${label}"]`).innerText();
  async function waitUntil(seconds) {
    if (!record) return;
    const remaining = started + seconds * 1000 - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
  }
  async function click(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (box)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
        steps: record ? 22 : 1,
      });
    await locator.click();
  }
  const nav = (name) => page.getByRole("button", { name, exact: true });
  async function top() {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    if (record) await page.waitForTimeout(650);
  }
  async function screenshot(name) {
    if (record)
      await page.screenshot({ path: path.join(assets, name), fullPage: false });
  }
  function passed(step) {
    results.push({
      run: record ? "recording" : "rehearsal",
      step,
      elapsedSeconds: Number(((Date.now() - started) / 1000).toFixed(2)),
    });
    console.log(`${record ? "RECORD" : "REHEARSE"}: ${step}`);
  }

  assert.equal(await metric("Essential-service access"), "100%");
  await screenshot("01-dashboard.png");
  passed("Dashboard: all communities served");
  await waitUntil(10);
  await click(nav("Anticipate"));
  await page.locator("#severity").focus();
  await page.locator("#severity").press("End");
  assert.equal(
    await metric("Flood-exposed connections"),
    String(expected.exposed),
  );
  await screenshot("02-anticipate.png");
  passed("Anticipate: spatial exposure at 100% simulated severity");
  await waitUntil(25);
  await click(page.getByRole("button", { name: "Apply simulated impact" }));
  assert.equal(await metric("Infrastructure disruptions"), "6");
  assert.equal(
    await metric("Essential-service access"),
    `${expected.impact.coverage}%`,
  );
  assert.equal(
    await metric("Communities connected"),
    `${expected.impact.served} / 10`,
  );
  await screenshot("03-respond.png");
  passed("Respond: actual closures and recalculated access");
  await waitUntil(40);
  await page
    .getByRole("heading", { name: "Community access matrix" })
    .scrollIntoViewIfNeeded();
  assert.equal(await page.locator("tbody tr").count(), 10);
  passed("Accessibility matrix: all ten communities analyzed");
  await waitUntil(52);
  await click(nav("Recover"));
  await top();
  assert.equal(await page.locator("#budget").inputValue(), "300");
  passed("Recover: limited $300k budget");
  await waitUntil(62);
  await click(
    page.getByRole("button", { name: "Optimize restoration", exact: true }),
  );
  await page
    .getByRole("heading", {
      name: `Restore ${expected.plan.best.reconnected} communities`,
    })
    .waitFor();
  assert.ok(expected.plan.best.cost <= 300);
  await page
    .getByText("Optimized vs. severity-first", { exact: true })
    .scrollIntoViewIfNeeded();
  await screenshot("04-recover.png");
  passed(
    `Exact optimization: $${expected.plan.best.cost}k, ${expected.plan.best.reconnected} communities reconnected`,
  );
  await waitUntil(80);
  await click(page.getByRole("button", { name: "Apply recommended plan" }));
  await top();
  assert.equal(
    await metric("Essential-service access"),
    `${expected.plan.best.metrics.coverage}%`,
  );
  assert.equal(
    await page.locator("#budget").inputValue(),
    String(300 - expected.plan.best.cost),
  );
  passed(
    "Recommended plan applied: real graph recomputation and remaining budget verified",
  );
  await waitUntil(93);
  await click(nav("Overview"));
  await top();
  assert.equal(await metric("Essential-service access"), "100%");
  await page
    .getByRole("heading", { name: "Recovery impact" })
    .scrollIntoViewIfNeeded();
  await screenshot("05-results.png");
  passed("Before-and-after results: restored essential-service access");
  await waitUntil(105);
  assert.deepEqual(
    pageErrors,
    [],
    "No runtime errors permitted in a successful demonstration",
  );
  return page;
}

try {
  command("ffmpeg", ["-version"]);
  command("ffprobe", ["-version"]);
  server = await createServer({
    root,
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
  });
  if (!process.env.SETU_URL) await server.listen();
  const target = process.env.SETU_URL || server.resolvedUrls.local[0];
  console.log(`Application: ${target}`);
  const { scenarios } = await server.ssrLoadModule("/src/data/scenarios.ts");
  const { analyze } = await server.ssrLoadModule("/src/lib/graph/index.ts");
  const { optimize } = await server.ssrLoadModule(
    "/src/lib/optimization/index.ts",
  );
  const { exposure } = await server.ssrLoadModule(
    "/src/features/anticipate/spatial.ts",
  );
  const scenario = scenarios[0],
    statuses = Object.fromEntries(
      scenario.disruptions.map((id) => [id, "closed"]),
    );
  const expected = {
    impact: analyze(scenario, statuses),
    plan: optimize(scenario, statuses, 300),
    exposed: exposure(scenario, 100).length,
  };
  browser = await chromium.launch({
    headless: false,
    executablePath,
    args: ["--window-size=1920,1080"],
  });
  const rehearsal = await browser.newContext({ viewport });
  try {
    await walkthrough(rehearsal, { target, expected });
  } finally {
    await rehearsal.close();
  }
  console.log(
    "Rehearsal passed. Starting 105-second genuine browser recording.",
  );
  mkdirSync(assets, { recursive: true });
  const recording = await browser.newContext({
    viewport,
    recordVideo: { dir: path.join(assets, ".recording"), size: viewport },
  });
  let page;
  try {
    page = await walkthrough(recording, { record: true, target, expected });
  } finally {
    await recording.close();
  }
  const video = page.video();
  assert.ok(video, "Playwright must provide an actual browser recording");
  const source = path.join(assets, "SETU-Nexus-Demo.webm");
  await video.saveAs(source);
  const pending = path.join(assets, ".SETU-Nexus-Demo.pending.mp4");
  command("ffmpeg", [
    "-y",
    "-i",
    source,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    pending,
  ]);
  const metadata = JSON.parse(
    command("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      pending,
    ]),
  );
  const stream = metadata.streams.find((s) => s.codec_type === "video");
  assert.equal(stream.width, 1920);
  assert.equal(stream.height, 1080);
  const duration = Number(metadata.format.duration);
  assert.ok(
    duration >= 90 && duration <= 120,
    `Duration ${duration}s is outside 90–120s`,
  );
  command("ffmpeg", ["-v", "error", "-i", pending, "-f", "null", "-"]); // Decode every frame to validate the actual file.
  const output = path.join(assets, "SETU-Nexus-Demo.mp4");
  renameSync(pending, output);
  writeFileSync(
    path.join(assets, "SETU-Nexus-Demo-verification.json"),
    JSON.stringify(
      {
        output,
        duration,
        width: stream.width,
        height: stream.height,
        codec: stream.codec_name,
        frameDecode: "passed",
        audio: "silent application walkthrough",
        expected,
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `PASS: ${output}; ${duration}s; ${stream.width}×${stream.height}; full decode passed.`,
  );
} catch (error) {
  console.error(`RECORDING NOT COMPLETED: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}
