import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { application, attachApplication } from "./demo-runtime.mjs";
import { walkthrough } from "./demo-walkthrough.mjs";
import { renderedContrast } from "./contrast.mjs";
if (process.argv.includes("--bundled")) process.env.SETU_BUNDLED = "1";
const app = await application();
const target = app.target;
const localChrome =
  "/Users/userselu/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(localChrome) ? localChrome : undefined);
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    reducedMotion: "reduce",
  });
  const unexpected = [];
  await attachApplication(context, app);
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === new URL(target).origin)
      return route.fallback();
    if (
      ["https://api.waterdata.usgs.gov", "https://api.weather.gov"].includes(
        new URL(route.request().url()).origin,
      )
    )
      return route.abort();
    unexpected.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(target);
  await page.locator(".status-strip").waitFor();
  await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
  const metric = async (label) =>
    page.locator(`[data-metric="${label}"]`).innerText();
  assert.equal(await metric("Essential-service access"), "100%");
  mkdirSync("demo-assets/.qa", { recursive: true });
  await page.screenshot({
    path: "demo-assets/.qa/01-dashboard.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Run simulation" }).click();
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.notEqual(await metric("Flood-exposed connections"), "0");
  await page.screenshot({
    path: "demo-assets/.qa/02-anticipate.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  assert.equal(await metric("Infrastructure disruptions"), "6");
  assert.equal(await metric("Communities connected"), "5/10");
  assert.equal(await metric("Essential-service access"), "58%");
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.screenshot({
    path: "demo-assets/.qa/03-respond.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("heading", { name: "Restore 5 communities" }).waitFor();
  const comparison = await page.locator(".comparison").innerText();
  assert.ok(comparison.includes("$240k · 2 repairs · 100% access"));
  assert.ok(comparison.includes("$285k · 2 repairs"));
  console.log(comparison);
  await page.screenshot({
    path: "demo-assets/.qa/04-recover.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Apply recommended plan", exact: true })
    .click();
  assert.equal(await metric("Essential-service access"), "100%");
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  await page.getByRole("button", { name: "Finish & reset" }).click();
  assert.equal(await metric("Infrastructure disruptions"), "0");
  await page.getByLabel("Scenario", { exact: true }).selectOption("nepal");
  assert.equal(await metric("Essential-service access"), "100%");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await page
    .getByRole("button", { name: "Step 6: Restoration optimization" })
    .click();
  await page.getByRole("button", { name: "Apply recommended plan" }).click();
  assert.equal(await metric("Essential-service access"), "100%");
  assert.equal(
    await page.getByLabel("Planning budget ($1,000)").inputValue(),
    "300",
  );
  await page
    .getByRole("button", { name: "Reset scenario", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  // Responsive charts resize through ResizeObserver after the viewport changes.
  await page.waitForFunction(
    () =>
      innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth,
    undefined,
    { timeout: 2000 },
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await context.setOffline(true); // All code/data is already loaded; run complete lifecycle offline.
  await page.getByRole("button", { name: "Run simulation" }).click();
  for (let i = 0; i < 7; i++)
    await page
      .getByRole("button", {
        name: i === 5 ? "Apply recommended plan" : "Next step",
        exact: true,
      })
      .click();
  assert.equal(await metric("Essential-service access"), "100%");
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: both scenarios, all eight steps, calculated metrics, applied budget, responsive layout, offline lifecycle, no unexpected requests or page errors. Four genuine screenshots saved.",
  );
  await context.close();
  const audits = [];
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
  ]) {
    const auditContext = await browser.newContext({ viewport });
    await attachApplication(auditContext, app);
    const auditPage = await auditContext.newPage();
    await auditPage.goto(target);
    for (const scenario of ["louisiana", "nepal"]) {
      await auditPage
        .getByLabel("Scenario", { exact: true })
        .selectOption(scenario);
      for (const name of [
        "Overview",
        "Anticipate",
        "Respond",
        "Recover",
        "Methodology",
      ]) {
        await auditPage.getByRole("button", { name, exact: true }).click();
        if (name === "Anticipate") {
          await auditPage.locator("#severity").focus();
          await auditPage.locator("#severity").press("End");
        }
        if (name === "Recover") {
          await auditPage
            .getByRole("button", { name: "Run simulation" })
            .click();
          await auditPage
            .getByRole("button", { name: "Step 6: Restoration optimization" })
            .click();
          await auditPage.locator("#budget").focus();
          assert.equal(
            await auditPage
              .locator(".budget-input")
              .evaluate((el) => getComputedStyle(el).outlineStyle),
            "solid",
          );
        }
        const result = await auditPage.evaluate(renderedContrast);
        audits.push({ viewport, scenario, page: name, ...result });
        await auditPage.screenshot({
          path: `demo-assets/.qa/${scenario}-${name.replaceAll(" ", "-")}-${viewport.width}.png`,
          fullPage: true,
        });
      }
      await auditPage
        .getByRole("button", { name: "Reset scenario", exact: true })
        .click();
    }
    assert.ok(
      await auditPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await auditContext.close();
  }
  writeFileSync(
    "demo-assets/.qa/contrast-report.json",
    JSON.stringify(audits, null, 2) + "\n",
  );
  const failures = audits.flatMap((a) =>
    a.failures.map((f) => ({
      viewport: a.viewport,
      scenario: a.scenario,
      page: a.page,
      ...f,
    })),
  );
  assert.deepEqual(
    failures,
    [],
    "Every rendered text sample must meet WCAG AA",
  );
  const demoContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });
  try {
    await walkthrough(demoContext, false, { app });
  } finally {
    await demoContext.close();
  }
  console.log(
    `PASS: ${audits.length} page/scenario/viewport contrast audits and complete recording rehearsal.`,
  );
} finally {
  if (browser) await browser.close();
  await app.server.close();
}
