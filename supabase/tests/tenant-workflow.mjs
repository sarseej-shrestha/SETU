// Run only against the dedicated local Supabase stack from this repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { build, preview } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const config = JSON.parse(
  execFileSync(
    process.env.SUPABASE_CLI || "supabase",
    ["status", "-o", "json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ),
);
assert.equal(config.API_URL, "http://127.0.0.1:54321");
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
  return { client, email, password, org };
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
await build({
  build: { outDir },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(config.API_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      config.PUBLISHABLE_KEY,
    ),
  },
  server: { host: "127.0.0.1", port: 0 },
});
const server = await preview({
  build: { outDir },
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage();
    await page.goto(server.resolvedUrls.local[0] + "operations");
    async function login(user) {
      await page.getByLabel("Email", { exact: true }).fill(user.email);
      await page.getByLabel("Password").fill(user.password);
      await page.getByRole("button", { name: "Sign in" }).click();
    }
    await login(a);
    await page
      .locator("li strong")
      .getByText("District exercise", { exact: true })
      .waitFor();
    await page.getByLabel("Title").fill("Browser incident");
    await page.getByRole("button", { name: "Create incident" }).click();
    await page
      .locator("li strong")
      .getByText("Browser incident", { exact: true })
      .waitFor();
    await page.reload();
    await page
      .locator("li strong")
      .getByText("Browser incident", { exact: true })
      .waitFor();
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
        document.querySelector("textarea")?.value ===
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
              resolve(rows.result[0]);
              r.result.close();
            };
            rows.onerror = () => reject(rows.error);
          };
        }),
    );
    assert.deepEqual(
      ok(await a.client.rpc("submit_report", saved.payload)),
      saved.receipt,
    );
    assert.match(
      (
        await a.client.rpc("submit_report", {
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
          .eq("organization_id", a.org),
      ).length,
      1,
    );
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
