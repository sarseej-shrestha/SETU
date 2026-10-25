import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
const target = process.env.SETU_URL || "http://127.0.0.1:5173";
const localChrome =
  "/Users/userselu/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(localChrome) ? localChrome : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
try {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    reducedMotion: "reduce",
  });
  const unexpected = [];
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === new URL(target).origin)
      return route.continue();
    unexpected.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(target);
  await page
    .getByRole("heading", { name: "A clearer path to resilience." })
    .waitFor();
  const metric = async (label) =>
    page.locator(`[data-metric="${label}"]`).innerText();
  assert.equal(await metric("Essential-service access"), "100%");
  mkdirSync("demo-assets", { recursive: true });
  await page.screenshot({
    path: "demo-assets/01-dashboard.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Run Disaster Simulation" }).click();
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.notEqual(await metric("Flood-exposed connections"), "0");
  await page.screenshot({
    path: "demo-assets/02-anticipate.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.equal(await metric("Infrastructure disruptions"), "6");
  assert.equal(await metric("Communities connected"), "5 / 10");
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.screenshot({ path: "demo-assets/03-respond.png", fullPage: true });
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("heading", { name: "Restore 5 communities" }).waitFor();
  await page.screenshot({ path: "demo-assets/04-recover.png", fullPage: true });
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.equal(await metric("Essential-service access"), "100%");
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("button", { name: "Finish & reset" }).click();
  assert.equal(await metric("Infrastructure disruptions"), "0");
  await page.getByLabel("Scenario", { exact: true }).selectOption("nepal");
  assert.equal(await metric("Essential-service access"), "100%");
  await page.getByRole("button", { name: "Run Disaster Simulation" }).click();
  await page
    .getByRole("button", { name: "Step 6: Restoration optimization" })
    .click();
  await page.getByRole("button", { name: "Apply recommended plan" }).click();
  assert.equal(await metric("Essential-service access"), "100%");
  assert.equal(
    await page.getByLabel("Available restoration budget ($1,000)").inputValue(),
    "60",
  );
  await page
    .getByRole("button", { name: "Reset scenario", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await context.setOffline(true); // All code/data is already loaded; run complete lifecycle offline.
  await page.getByRole("button", { name: "Run Disaster Simulation" }).click();
  for (let i = 0; i < 7; i++)
    await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.equal(await metric("Essential-service access"), "100%");
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: both scenarios, all eight steps, calculated metrics, applied budget, responsive layout, offline lifecycle, no external requests or page errors. Four genuine screenshots saved.",
  );
} finally {
  await browser.close();
}
