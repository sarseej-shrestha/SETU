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
  await page.locator(".status-strip").waitFor();
  assert.match(
    await page.locator(".status-strip").innerText(),
    /ACCESS\s+100%/,
  );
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
  await click("Run simulation");
  assert.equal(await metric("Essential-service access"), "100%");
  await click("Next step");
  await click("Next step");
  assert.equal(await page.locator(".incident-timeline li").count(), 6);
  assert.match(
    await page.locator(".incident-timeline").innerText(),
    /SIMULATED · Exercise replay/,
  );
  for (let i = 0; i < 3; i++) await click("Next step");
  assert.equal(await metric("Essential-service access"), "58%");
  assert.equal(await metric("Communities connected"), "5/10");
  assert.equal(await button("Next step").count(), 0);
  const comparison = await page.locator(".comparison").innerText();
  assert.ok(comparison.includes("$240k · 2 repairs · 100% access"));
  const work = await page.locator(".work-order-table").innerText();
  assert.match(work, /South crossing\s+\$120k/);
  assert.match(work, /East Hammond–Southeast community link\s+\$120k/);
  assert.match(work, /Unspent\s+\$60k/);
  assert.match(await page.locator(".proof").innerText(), /Seed 2026/);
  assert.match(await page.locator(".proof").innerText(), /86\.2%/);
  assert.match(
    await page.locator(".optimization-result").innerText(),
    /Restore 5 communities\s+\+8,300/,
  );
  assert.equal(await metric("Infrastructure disruptions"), "6");
  assert.match(
    await page.locator(".status-strip").innerText(),
    /11,400\/19,700/,
  );
  assert.match(
    comparison,
    /Severity-first\s+\+3 communities\s+\$285k · 2 repairs · 85% access/,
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
  await click("Methodology");
  const about = await page.locator("#pilot").innerText();
  for (const term of ["Request pilot", "FEMA", "90-day pilot"])
    assert.ok(about.includes(term), term);
  await page.getByLabel("Scenario", { exact: true }).selectOption("nepal");
  await click("Run simulation");
  await click("Step 6: Restoration optimization");
  assert.equal(await metric("Essential-service access"), "53%");
  assert.match(await page.locator(".comparison").innerText(), /NPR 20\.02M/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page
      .locator(".console-view")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) > 0),
  );
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.context().setOffline(true);
  await page.reload();
  await button("Apply recommended plan").waitFor();
  assert.match(await page.locator(".comparison").innerText(), /NPR 20\.02M/);
  await page.context().setOffline(false);
  await click("Apply recommended plan");
  assert.equal(await metric("Essential-service access"), "100%");
  assert.equal(await page.locator("#budget").inputValue(), "300");
  await page.keyboard.press("r");
  assert.equal(await button("Overview").getAttribute("aria-current"), "page");
  await page.keyboard.press("2");
  assert.equal(await button("Anticipate").getAttribute("aria-current"), "page");
  await click("Run simulation");
  await page.locator("body").press("Space");
  assert.equal(await button("Anticipate").getAttribute("aria-current"), "page");
  await page.goto(new URL("?view=pilot", url).href);
  await page
    .locator("#pilot")
    .getByRole("link", { name: "SETU repository" })
    .waitFor();
  console.log("Guided entry verified", url);
} finally {
  await browser.close();
}
