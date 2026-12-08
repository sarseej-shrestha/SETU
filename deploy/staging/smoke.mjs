import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

// Uses only the test users' privileges. Each run creates one new exercise incident.
export async function exerciseSmoke({
  page,
  api,
  key,
  origin,
  org,
  commander,
  field,
  onQueued,
  checkpoint = async () => {},
  fallback = false,
}) {
  const client = createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const auth = await client.auth.signInWithPassword(commander);
  assert.ifError(auth.error);
  const csv = await readFile(
    new URL("../../regions/robert-v1/setup.csv", import.meta.url),
    "utf8",
  );
  const settings = Object.fromEntries(
    csv
      .trim()
      .split("\n")
      .slice(1)
      .map((row) => {
        const [k, value, unit, provenance, source, date] = row.split(",");
        return [k, { value, unit, provenance, source, date }];
      }),
  );
  const reset = await client.rpc("reset_robert_exercise", {
    org,
    request: randomUUID(),
    variant: "B",
    settings,
  });
  assert.ifError(reset.error);
  const incident = reset.data.id;
  const fieldClient = createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const fieldAuth = await fieldClient.auth.signInWithPassword(field);
  assert.ifError(fieldAuth.error);
  const fieldId = fieldAuth.data.user.id;
  await page.goto(
    origin +
      "/operations?incident=" +
      incident +
      (fallback ? "&planner=local" : ""),
  );
  async function login(account) {
    await page.getByLabel("Email", { exact: true }).fill(account.email);
    await page.getByLabel("Password").fill(account.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Organization", { exact: true }).selectOption(org);
    await page.getByLabel("Active incident").selectOption(incident);
  }
  await login(commander);
  await checkpoint("evidence", { incident, page });
  assert.equal(
    await page.getByLabel("Approval objective").inputValue(),
    "water.v1",
  );
  await page.getByLabel("Approval objective").selectOption("water.leximax.v2");
  await checkpoint("compare", { incident, page });
  await page.getByRole("button", { name: "Request ranked policies" }).click();
  if (onQueued) {
    await page.getByText(/Job queued/).waitFor();
    await onQueued();
  }
  await page
    .getByText("Stored run objective · water.leximax.v2")
    .waitFor({ timeout: 65000 });
  await checkpoint("ranked", { incident, page });
  await page
    .getByRole("button", { name: "Approve policy 1", exact: true })
    .click();
  const assignment = page
    .locator("article")
    .filter({ has: page.getByRole("button", { name: "Delegate assignment" }) })
    .first();
  await checkpoint("reserve", { incident, page, client });
  await assignment.getByLabel("Field personnel").selectOption(fieldId);
  await assignment.getByRole("button", { name: "Delegate assignment" }).click();
  // Wait for delegation to commit before switching accounts.
  await page
    .getByText("Assignment delegated", { exact: true })
    .waitFor({ state: "attached", timeout: 3000 })
    .catch(async () => {
      const rows = await fieldClient
        .from("assignments")
        .select("assignee")
        .eq("incident_id", incident)
        .eq("assignee", fieldId);
      assert.ifError(rows.error);
      assert.ok(rows.data.length);
    });
  await page.getByRole("button", { name: "Sign out" }).click();
  await login(field);
  await checkpoint("field", { incident, page });
  await page
    .getByRole("button", { name: "Acknowledge assignment" })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Start assignment" })
    .first()
    .waitFor();
  await page.getByRole("button", { name: "Refresh operational state" }).click();
  await page.getByRole("button", { name: /Capture handover revision/ }).click();
  const captured = page.locator(".print-handover");
  await captured
    .getByText("water.leximax.v2 · exercise · input revision 2")
    .waitFor();
  assert.match(await captured.innerText(), /acknowledged/);
  await checkpoint("handover", { incident, page });
  await page.getByRole("button", { name: "Sign out" }).click();
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const env = process.env;
  if (
    !process.argv.includes("--hosted") ||
    !/^[a-z0-9.-]+$/.test(env.SETU_WEB_HOST ?? "") ||
    env.VITE_SUPABASE_URL !== "https://" + env.SETU_PROJECT_REF + ".supabase.co"
  )
    throw Error("Run staging preflight and explicitly select --hosted.");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await exerciseSmoke({
      page,
      api: env.VITE_SUPABASE_URL,
      key: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      origin: "https://" + env.SETU_WEB_HOST,
      org: env.SETU_EXERCISE_ORG,
      commander: {
        email: env.SETU_EXERCISE_EMAIL,
        password: env.SETU_EXERCISE_PASSWORD,
      },
      field: { email: env.SETU_FIELD_EMAIL, password: env.SETU_FIELD_PASSWORD },
    });
    console.log(
      "Hosted exercise solve, approval, field acknowledgment and handover passed.",
    );
  } catch {
    console.error(
      "Hosted exercise smoke failed. Inspect the authorized staging tenant and worker health.",
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
