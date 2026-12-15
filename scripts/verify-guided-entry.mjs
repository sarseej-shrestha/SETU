import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const url = process.argv[2] ?? "https://setu-development.onrender.com/demo";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const metric = (name) =>
    page.locator('[data-metric="' + name + '"]').innerText();
  await page.goto(url);
  await page.getByText(/SETU helps parish emergency planners/).waitFor();
  assert.match(await page.locator(".stakes").innerText(), /58%.*\$240k.*100%/s);
  for (const severity of [30, 100]) {
    await click("Anticipate");
    await page.locator("#severity").fill(String(severity));
    const exposed = Number(await metric("Flood-exposed connections"));
    await click("Apply simulated impact");
    assert.equal(await metric("Infrastructure disruptions"), String(exposed));
    assert.equal(exposed, severity === 30 ? 5 : 11);
    console.log(severity, exposed);
  }
  await click("Respond");
  assert.doesNotMatch(
    await page.getByLabel("Select infrastructure").innerText(),
    /East[–-]East|West[–-]West/i,
  );
  await click("Run Disaster Simulation");
  assert.equal(await metric("Essential-service access"), "100%");
  for (let i = 0; i < 5; i++) await click("Next step");
  assert.equal(await metric("Essential-service access"), "58%");
  assert.equal(await metric("Communities connected"), "5 / 10");
  assert.equal(await button("Next step").count(), 0);
  const comparison = await page.locator(".comparison").innerText();
  assert.ok(comparison.includes("$240k · 2 repairs · 100% access"));
  assert.match(
    comparison,
    /Severity baseline\s+\+3 communities\s+\$285k · 2 repairs · 85% access/,
  );
  console.log(comparison);
  await click("Apply recommended plan");
  assert.equal(await metric("Essential-service access"), "100%");
  assert.equal(await page.locator("#budget").inputValue(), "300");
  assert.match(
    await page.locator(".demo-description").innerText(),
    /\$60k unspent.*4 connections still closed/s,
  );
  assert.equal(await page.getByText(/Restore 0 communities/).count(), 0);
  await click("Next step");
  await click("Finish & reset");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("Export report"),
  ]);
  JSON.parse(await readFile(await file.path(), "utf8"));
  await page.getByText(/Report download started/).waitFor();
  await page.locator(".notice").waitFor({ state: "hidden" });
  await click("Pilot SETU");
  const about = await page.locator("#pilot").innerText();
  for (const term of [
    "How SETU reaches real data",
    "annual subscription",
    "emergency management office",
    "FEMA",
  ])
    assert.ok(about.includes(term));
  await page.getByLabel("Scenario", { exact: true }).selectOption("nepal");
  await click("Run Disaster Simulation");
  await click("Step 6: Restoration optimization");
  assert.notEqual(await metric("Essential-service access"), "58%");
  assert.match(await page.locator(".comparison").innerText(), /NPR/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page
      .locator(".nav")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) > 0),
  );
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.context().setOffline(true);
  await page.reload();
  await button("Apply recommended plan").waitFor();
  assert.match(await page.locator(".comparison").innerText(), /NPR/);
  await page.context().setOffline(false);
  console.log("Guided entry verified", url);
} finally {
  await browser.close();
}
