// Run only against the dedicated local Supabase stack from this repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";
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
    await admin
      .from("resources")
      .insert({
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

const server = await createServer({
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(config.API_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      config.PUBLISHABLE_KEY,
    ),
  },
  server: { host: "127.0.0.1", port: 0 },
});
await server.listen();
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
    await page.getByText("District exercise", { exact: true }).waitFor();
    await page.getByLabel("Title").fill("Browser incident");
    await page.getByRole("button", { name: "Create incident" }).click();
    await page.getByText("Browser incident", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("Browser incident", { exact: true }).waitFor();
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
}
console.log(
  "Verified two Supabase accounts, RLS, tenant FK, role denial, concurrent idempotency, payload conflict and browser persistence across reload and account switch.",
);
