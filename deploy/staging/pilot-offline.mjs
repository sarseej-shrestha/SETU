// Run from the repository root using the same scoped environment as pilot.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { demoTarget } from "./demo-target.mjs";
const e = process.env,
  origin = demoTarget(e),
  org = e.SETU_EXERCISE_ORG;
const client = createClient(
  e.VITE_SUPABASE_URL,
  e.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
assert.ifError(
  (
    await client.auth.signInWithPassword({
      email: e.SETU_EXERCISE_EMAIL,
      password: e.SETU_EXERCISE_PASSWORD,
    })
  ).error,
);
async function rpc(name, args) {
  const r = await client.rpc(name, { org, ...args });
  assert.ifError(r.error);
  return r.data;
}
const settings = Object.fromEntries(
  readFileSync(
    new URL("../../regions/robert-v1/setup.csv", import.meta.url),
    "utf8",
  )
    .trim()
    .split("\n")
    .slice(1)
    .map((row) => {
      const [k, value, unit, provenance, source, date] = row.split(",");
      return [k, { value, unit, provenance, source, date }];
    }),
);
const { id: incident, revision } = await rpc("reset_robert_exercise", {
  settings,
  variant: "A",
  request: randomUUID(),
});
const { job_id: job } = await rpc("compare_objective", {
  incident,
  expected: revision,
  objective: "water.v1",
  request: randomUUID(),
  coverage_bp: 10000,
  deadline: 300,
  crew_ids: ["a", "b"],
});
const ticket = await rpc("issue_demo_wake", { incident, job });
const wake = await fetch("https://setu-demo-planner.onrender.com/solve", {
  method: "POST",
  headers: { Origin: origin, "Content-Type": "text/plain" },
  body: ticket,
});
assert.equal((await wake.json()).status, "ranked");
const run = (await rpc("get_operational_state", { incident })).run;
const browser = await chromium.launch({ executablePath: e.CHROMIUM_PATH });
try {
  const ctx = await browser.newContext(),
    page = await ctx.newPage();
  async function login() {
    await page.getByLabel("Email", { exact: true }).fill(e.SETU_FIELD_EMAIL);
    await page.getByLabel("Password").fill(e.SETU_FIELD_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Organization", { exact: true }).selectOption(org);
    await page.getByLabel("Active incident").selectOption(incident);
  }
  await page.goto(origin + "/operations?incident=" + incident);
  await login();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const description = "Pilot offline observation " + randomUUID();
  await ctx.setOffline(true);
  await page.getByLabel("Field observation").fill(description);
  await page.getByRole("button", { name: "Queue report" }).click();
  await page.getByText("queued", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("queued", { exact: true }).waitFor();
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (k.endsWith("-auth-token")) localStorage.removeItem(k);
  });
  await page.reload();
  await page.getByLabel("Email", { exact: true }).waitFor();
  await ctx.setOffline(false);
  await login();
  await page.getByRole("button", { name: "Synchronize now" }).click();
  await page.getByText("accepted", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Synchronize now" }).click();
  const reports = await client
    .from("field_reports")
    .select("id")
    .eq("organization_id", org)
    .eq("incident_id", incident)
    .eq("description", description);
  assert.ifError(reports.error);
  assert.equal(reports.data.length, 1);
  const current = await rpc("get_operational_state", { incident });
  assert.ok(current.revision > revision);
  for (const expected of [revision, current.revision]) {
    const rejected = await client.rpc("approve_objective", {
      org,
      incident,
      run: run.id,
      objective: "water.v1",
      policy: run.result.alternatives[0].policy_hash,
      expected,
      request: randomUUID(),
    });
    assert.match(rejected.error?.message ?? "", /stale_revision/);
  }
  assert.equal(
    (await rpc("get_operational_state", { incident })).assignments.length,
    0,
  );
  console.log(
    JSON.stringify({
      incident,
      job,
      report: reports.data[0].id,
      offline_reload: true,
      reauthenticated: true,
      server_reports: 1,
      old_policy_rejected_at_revisions: [revision, current.revision],
      assignments: 0,
    }),
  );
} finally {
  await browser.close();
}
