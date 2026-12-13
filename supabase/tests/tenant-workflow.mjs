// Run only against the dedicated local Supabase stack from this repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { build, preview } from "vite";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const config = process.env.SETU_LOCAL_RESTORE_CONFIG
  ? JSON.parse(await readFile(process.env.SETU_LOCAL_RESTORE_CONFIG, "utf8"))
  : JSON.parse(
      execFileSync(
        process.env.SUPABASE_CLI || "supabase",
        ["status", "-o", "json"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
if (process.env.SETU_LOCAL_RESTORE_CONFIG) {
  assert.match(config.API_URL, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(config.DB_URL, /dbname=setu_restore_[a-f0-9]{32}/);
} else assert.equal(config.API_URL, "http://127.0.0.1:54321");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(config.API_URL, config.SERVICE_ROLE_KEY, options);
const ok = ({ data, error }) => {
  assert.ifError(error);
  return data;
};
async function account(role) {
  const org = randomUUID(),
    email = org + "@example.test",
    password = randomUUID();
  const { user } = ok(
    await admin.auth.admin.createUser({ email, password, email_confirm: true }),
  );
  ok(await admin.from("organizations").insert({ id: org, name: org }));
  ok(
    await admin
      .from("memberships")
      .insert({ organization_id: org, user_id: user.id, role }),
  );
  const client = createClient(config.API_URL, config.PUBLISHABLE_KEY, options);
  ok(await client.auth.signInWithPassword({ email, password }));
  return { client, email, password, org, id: user.id };
}
const a = await account("coordinator"),
  b = await account("field");
const request = {
  org: a.org,
  request: randomUUID(),
  title: "District exercise",
  timezone: "America/Chicago",
  mode: "exercise",
};
const [first, duplicate] = await Promise.all([
  a.client.rpc("create_incident", request),
  a.client.rpc("create_incident", request),
]);
assert.deepEqual(ok(first), ok(duplicate));
assert.match(
  (await a.client.rpc("create_incident", { ...request, title: "Changed" }))
    .error.message,
  /payload_mismatch/,
);
assert.match(
  (await b.client.rpc("create_incident", request)).error.message,
  /authorization_failure/,
);
assert.match(
  (await b.client.rpc("create_incident", { ...request, org: b.org })).error
    .message,
  /authorization_failure/,
);
assert.deepEqual(
  ok(await b.client.from("incidents").select("id").eq("id", first.data.id)),
  [],
);
assert.equal(
  ok(
    await a.client
      .from("incident_revisions")
      .select()
      .eq("incident_id", first.data.id),
  ).length,
  1,
);
assert.equal(
  (
    await admin.from("resources").insert({
      organization_id: b.org,
      incident_id: first.data.id,
      id: randomUUID(),
      record: {},
    })
  ).error.code,
  "23503",
);
assert.equal(
  (
    await a.client
      .from("memberships")
      .update({ role: "coordinator" })
      .eq("organization_id", b.org)
  ).error.code,
  "42501",
);

const outDir = await mkdtemp(join(tmpdir(), "setu-offline-"));
const buildOptions = {
  build: { outDir },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(config.API_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      config.PUBLISHABLE_KEY,
    ),
  },
  server: { host: "127.0.0.1", port: 0 },
};
await build(buildOptions);
const server = await preview({
  build: { outDir },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const context = await browser.newContext();
    let page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (err) => console.error("Browser error", err.message));
    page.on("response", async (r) => {
      if (r.url().includes("/rpc/") && r.status() >= 400)
        console.error(
          "Command failed",
          r.url().split("/").pop(),
          (await r.json()).message,
        );
    });
    await page.goto(server.resolvedUrls.local[0] + "operations");
    async function login(user) {
      await page.getByLabel("Email", { exact: true }).fill(user.email);
      await page.getByLabel("Password").fill(user.password);
      await page.getByRole("button", { name: "Sign in" }).click();
    }
    await login(a);
    await page
      .getByLabel("Active incident")
      .locator("option")
      .filter({ hasText: "District exercise" })
      .waitFor({ state: "attached" });
    await page
      .locator("summary")
      .filter({ hasText: /^Create incident$/ })
      .click();
    await page.getByLabel("Title").fill("Browser incident");
    await page.getByRole("button", { name: "Create incident" }).click();
    await page
      .getByLabel("Active incident")
      .locator("option")
      .filter({ hasText: "Browser incident" })
      .waitFor({ state: "attached" });
    await page.reload();
    await page
      .getByLabel("Active incident")
      .locator("option")
      .filter({ hasText: "Browser incident" })
      .waitFor({ state: "attached" });
    const enginePython =
      process.env.SETU_PYTHON || "services/engine/.venv/bin/python";
    const engineEnv = {
      ...process.env,
      PYTHONPATH: "services/engine/src",
      SETU_ADMIN_DSN: config.DB_URL,
    };
    execFileSync(
      enginePython,
      [
        "-m",
        "setu.worker.install_exercise",
        "tests/fixtures/reference/parallel-access.json",
      ],
      { env: engineEnv },
    );
    if (process.argv.includes("--regional")) {
      const { checkRegional } = await import("./robert-browser.mjs");
      await checkRegional(page, a, b, engineEnv, enginePython);
    }
    if (process.argv.includes("--pilot")) {
      const { verifyPilot } = await import("../../deploy/staging/pilot.mjs");
      const pilotCommander = await account("coordinator"),
        pilotField = await account("field");
      ok(
        await admin.from("memberships").insert({
          organization_id: pilotCommander.org,
          user_id: pilotField.id,
          role: "field",
        }),
      );
      execFileSync(
        enginePython,
        ["regions/robert-v1/package.py", "--install"],
        { env: engineEnv },
      );
      const pilotOptions = {
        browser,
        origin: server.resolvedUrls.local[0].replace(/\/$/, ""),
        api: config.API_URL,
        key: config.PUBLISHABLE_KEY,
        org: pilotCommander.org,
        commander: {
          email: pilotCommander.email,
          password: pilotCommander.password,
        },
        field: { email: pilotField.email, password: pilotField.password },
        onQueued: () =>
          execFileSync(
            enginePython,
            ["supabase/tests/process_one.py", pilotCommander.org],
            { env: engineEnv },
          ),
      };
      if (process.argv.includes("--corridor")) {
        const { corridorWorkflow } = await import("./corridor-workflow.mjs");
        console.log(
          "Corridor receipt",
          JSON.stringify(await corridorWorkflow(pilotOptions)),
        );
      }
      const result = await verifyPilot(pilotOptions);
      console.log("Pilot lifecycle receipt", JSON.stringify(result));
    }
    if (process.argv.includes("--staging-smoke")) {
      const { exerciseSmoke } = await import("../../deploy/staging/smoke.mjs");
      const commander = await account("coordinator"),
        field = await account("field");
      ok(
        await admin.from("memberships").insert({
          organization_id: commander.org,
          user_id: field.id,
          role: "field",
        }),
      );
      const isolated = await browser.newPage();
      try {
        await exerciseSmoke({
          page: isolated,
          origin: server.resolvedUrls.local[0].replace(/\/$/, ""),
          api: config.API_URL,
          key: config.PUBLISHABLE_KEY,
          org: commander.org,
          commander: { email: commander.email, password: commander.password },
          field: { email: field.email, password: field.password },
          onQueued: () =>
            execFileSync(
              enginePython,
              ["supabase/tests/process_one.py", commander.org],
              { env: engineEnv },
            ),
        });
      } finally {
        await isolated.close();
      }
      console.log(
        "Staging smoke command passed against the local production build.",
      );
    }
    await page.getByLabel("Active incident").selectOption(first.data.id);
    await page.getByLabel("Field observation").fill("Observer at crossing");
    await page.getByRole("button", { name: "Queue report" }).click();
    await page.getByText("accepted", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Refresh operational state" })
      .click();
    await page
      .getByLabel("Review rationale")
      .fill("Confirmed by exercise observer");
    await page.getByRole("button", { name: "Accept evidence" }).click();
    await page
      .locator('li[id^="evidence-"]')
      .filter({ hasText: "Observer at crossing · accepted" })
      .waitFor();
    await page
      .getByRole("button", { name: "Load bounded water exercise" })
      .click();
    const selectedObjective = process.argv.includes("--alternative")
      ? "water.leximax.v2"
      : "water.v1";
    assert.equal(
      await page.getByLabel("Approval objective").inputValue(),
      "water.v1",
    );
    if (selectedObjective !== "water.v1")
      await page
        .getByLabel("Approval objective")
        .selectOption(selectedObjective);
    await page.getByRole("button", { name: "Request ranked policies" }).click();
    await page.getByText(/Job queued/).waitFor();
    execFileSync(enginePython, ["supabase/tests/process_one.py", a.org], {
      env: engineEnv,
    });
    await page
      .getByRole("button", { name: "Approve policy 1", exact: true })
      .click();
    await page
      .locator(".ledger dl > div")
      .filter({ has: page.getByText("Reserved", { exact: true }) })
      .getByText("60 mL", { exact: true })
      .waitFor();
    await page
      .getByLabel("Observation evidence")
      .fill("Inspected eastern approach");
    await page.getByRole("button", { name: "Record east" }).click();
    await page.getByRole("button", { name: "Refresh assignments" }).click();
    ok(
      await admin
        .from("memberships")
        .insert({ organization_id: a.org, user_id: b.id, role: "field" }),
    );
    await page.getByRole("button", { name: "Refresh assignments" }).click();
    let delegated = 0;
    for (const article of await page
      .locator("article")
      .filter({
        has: page.getByRole("button", { name: "Delegate assignment" }),
      })
      .all()) {
      await article.getByLabel("Field personnel").selectOption(b.id);
      await article
        .getByRole("button", { name: "Delegate assignment" })
        .click();
      delegated++;
      for (let attempt = 0; attempt < 50; attempt++) {
        const rows = ok(
          await a.client
            .from("assignments")
            .select("id")
            .eq("incident_id", first.data.id)
            .eq("assignee", b.id),
        );
        if (rows.length === delegated) break;
        assert.ok(attempt < 49, "Delegation did not persist");
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    await page.getByRole("button", { name: "Sign out" }).click();
    console.log("Switching to field account");
    await login(b);
    await page.getByLabel("Organization", { exact: true }).selectOption(a.org);
    await page.getByLabel("Active incident").selectOption(first.data.id);
    const assignment = page
      .locator("article")
      .filter({
        has: page.getByRole("button", { name: "Acknowledge assignment" }),
      })
      .first();
    await assignment
      .getByRole("button", { name: "Acknowledge assignment" })
      .click();
    const acknowledged = page
      .locator("article")
      .filter({ has: page.getByRole("button", { name: "Start assignment" }) })
      .first();
    await acknowledged
      .getByRole("button", { name: "Start assignment" })
      .click();
    const underway = page
      .locator("article")
      .filter({ has: page.getByRole("button", { name: "Record completion" }) })
      .first();
    await underway
      .getByLabel("Outcome evidence")
      .fill("Crew confirmed work complete");
    await underway.getByRole("button", { name: "Record completion" }).click();
    await page
      .locator("#incident-field article")
      .getByText(/· completed/)
      .first()
      .waitFor();
    await page
      .getByRole("button", { name: "Refresh operational state" })
      .click();
    await page
      .getByRole("button", { name: /Capture handover revision/ })
      .click();
    const report = page.locator(".print-handover");
    await report
      .getByText("Crew confirmed work complete", { exact: false })
      .waitFor();
    const captured = await report.innerText();
    assert.ok(
      captured.includes(selectedObjective + " · exercise · input revision"),
    );
    assert.match(captured, /Residual water demand/);
    assert.match(captured, /SHA-256/);
    await page
      .getByRole("button", { name: /Capture handover revision/ })
      .click();
    assert.equal(await report.innerText(), captured);
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf();
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("button", { name: "Sign out" }).click();
    ok(
      await admin
        .from("memberships")
        .delete()
        .eq("user_id", b.id)
        .eq("organization_id", a.org),
    );
    await login(a);
    await page
      .getByLabel("Active incident")
      .selectOption(
        ok(
          await a.client
            .from("incidents")
            .select("id")
            .eq("organization_id", a.org)
            .eq("title", "Browser incident")
            .single(),
        ).id,
      );
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page
      .getByLabel("Field observation")
      .fill("Draft before disconnection");
    await page.context().setOffline(true);
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector("#incident-field textarea[required]")?.value ===
        "Draft before disconnection",
    );
    await page
      .getByLabel("Field observation")
      .fill("Offline bridge inspection");
    await page.getByRole("button", { name: "Queue report" }).click();
    await page.getByText("queued", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("queued", { exact: true }).waitFor();
    await page.context().setOffline(false);
    await page.getByRole("button", { name: "Synchronize now" }).click();
    await page.getByText("accepted", { exact: true }).waitFor();
    const reports = ok(
      await a.client
        .from("field_reports")
        .select("description")
        .eq("description", "Offline bridge inspection"),
    );
    assert.equal(reports.length, 1);
    const saved = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open("setu-field-v1");
          r.onsuccess = () => {
            const rows = r.result
              .transaction("outbox")
              .objectStore("outbox")
              .getAll();
            rows.onsuccess = () => {
              resolve(
                rows.result.find(
                  (r) => r.payload.description === "Offline bridge inspection",
                ),
              );
              r.result.close();
            };
            rows.onerror = () => reject(rows.error);
          };
        }),
    );
    assert.deepEqual(
      ok(await a.client.rpc(saved.command, saved.payload)),
      saved.receipt,
    );
    assert.match(
      (
        await a.client.rpc(saved.command, {
          ...saved.payload,
          description: "changed",
        })
      ).error.message,
      /payload_mismatch/,
    );
    await page.context().setOffline(true);
    await page
      .getByLabel("Field observation")
      .fill("Awaiting membership verification");
    await page.getByRole("button", { name: "Queue report" }).click();
    await page.getByText("queued", { exact: true }).waitFor();
    ok(await admin.from("memberships").delete().eq("organization_id", a.org));
    await page.context().setOffline(false);
    await page.getByRole("button", { name: "Synchronize now" }).click();
    await page
      .getByText(/Organization membership could not be verified/)
      .waitFor();
    assert.equal(
      ok(
        await admin
          .from("field_reports")
          .select("id")
          .eq("organization_id", a.org)
          .eq("description", "Offline bridge inspection"),
      ).length,
      1,
    );
    if (process.argv.includes("--upgrade")) {
      // Ship a second actual shell to the same origin while a report is queued.
      await build({
        ...buildOptions,
        plugins: [
          {
            name: "release-verification-stamp",
            transformIndexHtml: () => [
              {
                tag: "meta",
                attrs: { name: "setu-upgrade-check", content: "second-build" },
                injectTo: "head",
              },
            ],
          },
        ],
      });
      const installedTarget = context.waitForEvent("serviceworker", {
        timeout: 15000,
      });
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        await reg.update();
      });
      await page.waitForFunction(
        async () => Boolean((await navigator.serviceWorker.ready).waiting),
        {},
        { timeout: 15000 },
      );
      // Closing the last controlled client permits activation, but does not wait
      // for it. Observe the replacement worker independently of that window.
      const replacement = await installedTarget;
      const activation = await replacement.evaluateHandle(() => {
        const next = self.registration.waiting;
        if (!next) throw Error("Replacement has no waiting worker");
        return {
          done: new Promise((resolve, reject) => {
            const timer = setTimeout(
              () => reject(Error("Replacement failed to activate")),
              15000,
            );
            next.addEventListener("statechange", () => {
              if (next.state === "activated") {
                clearTimeout(timer);
                resolve(true);
              }
              if (next.state === "redundant") {
                clearTimeout(timer);
                reject(Error("Replacement became redundant"));
              }
            });
          }),
        };
      });
      const origin = page.url();
      await page.close();
      await activation.evaluate((state) => state.done);
      await activation.dispose();
      page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.goto(origin);
      await page
        .locator('meta[name="setu-upgrade-check"]')
        .waitFor({ state: "attached" });
      ok(
        await admin.from("memberships").insert({
          organization_id: a.org,
          user_id: a.id,
          role: "coordinator",
        }),
      );
      await page.reload();
      await page
        .getByText("Awaiting membership verification · accepted", {
          exact: false,
        })
        .first()
        .waitFor();
      assert.equal(
        ok(
          await a.client
            .from("field_reports")
            .select("id")
            .eq("description", "Awaiting membership verification"),
        ).length,
        1,
      );
      console.log(
        "Verified queued report survived production shell upgrade and received one server acknowledgment.",
      );
    }
    const requests = await page.evaluate(async () => {
      const keys = await caches.keys();
      return (
        await Promise.all(
          keys.map(async (k) =>
            (await (await caches.open(k)).keys()).map((r) => r.url),
          ),
        )
      ).flat();
    });
    assert.ok(
      requests.every((u) => new URL(u).origin === new URL(page.url()).origin),
    );
    await page.getByRole("button", { name: "Sign out" }).click();
    console.log("Switching to field account");
    await login(b);
    await page.getByText("No incidents in this organization.").waitFor();
    assert.equal(await page.getByText("Browser incident").count(), 0);
    assert.equal(
      await page.getByRole("button", { name: "Create incident" }).count(),
      0,
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
  await rm(outDir, { recursive: true, force: true });
}
console.log(
  "Verified two Supabase accounts, RLS, tenant FK, role denial, concurrent idempotency, payload conflict and production service-worker offline reload, draft recovery, queued report replay, single server receipt and account switch.",
);
