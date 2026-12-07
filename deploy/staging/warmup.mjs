// Operator-initiated readiness check. Each invocation creates a separate exercise.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { demoTarget } from "./demo-target.mjs";
import { chromium } from "playwright";
const e = process.env;
const origin = demoTarget(e);
const browser = await chromium.launch({ executablePath: e.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.goto(origin + "/operations");
  await page.getByLabel("Email", { exact: true }).fill(e.SETU_EXERCISE_EMAIL);
  await page.getByLabel("Password").fill(e.SETU_EXERCISE_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByLabel("Organization", { exact: true })
    .selectOption(e.SETU_EXERCISE_ORG);
  await page
    .getByText("Start a fresh regional exercise", { exact: true })
    .click();
  await page.getByLabel("Matched exercise variant").selectOption("A");
  const reset = page.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc/reset_robert_exercise") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create fresh Robert exercise" })
    .click();
  const response = await reset;
  assert.ok(response.ok());
  const { id: incident } = await response.json();
  await page.waitForFunction(
    (id) =>
      document.querySelector('[aria-label="Active incident"]')?.value === id,
    incident,
  );
  const permalink = await page
    .getByRole("link", { name: "Link to active incident" })
    .getAttribute("href");
  assert.equal(permalink, "?incident=" + incident);
  const queuing = page.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc/compare_objective") &&
      r.request().method() === "POST",
  );
  const start = performance.now();
  await page
    .getByRole("button", { name: "Warm up planner with one crew" })
    .click();
  const queued = await queuing;
  assert.ok(queued.ok());
  const { job_id: job } = await queued.json();
  await page.getByText(/Request saved. Waking the exercise planner/).waitFor();
  await page
    .getByText("Planner ready. Ranked policies saved.", { exact: true })
    .waitFor({ timeout: 125000 });
  await page
    .getByText("Stored run objective · water.v1", { exact: true })
    .waitFor();
  const seconds = Number(((performance.now() - start) / 1000).toFixed(2));
  await page.goto(origin + "/operations?incident=" + randomUUID());
  await page
    .getByLabel("Organization", { exact: true })
    .selectOption(e.SETU_EXERCISE_ORG);
  await page
    .getByText("The selected incident is unavailable in this organization.")
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Request ranked policies" }).count(),
    0,
  );
  console.log(
    JSON.stringify({
      incident,
      job,
      seconds,
      completed_at: new Date().toISOString(),
    }),
  );
} finally {
  await browser.close();
}
