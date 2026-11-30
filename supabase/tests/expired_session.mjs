// Intended for restored_browser.py --expired-session with a six-second GoTrue JWT.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import { build, preview } from "vite";

const cfg = JSON.parse(
  await readFile(process.env.SETU_LOCAL_RESTORE_CONFIG, "utf8"),
);
assert.match(cfg.API_URL, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(cfg.DB_URL, /dbname=setu_restore_[a-f0-9]{32}/);
const admin = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
function ok(result) {
  assert.ifError(result.error);
  return result.data;
}
const org = randomUUID(),
  email = org + "@example.test",
  password = randomUUID();
const { user } = ok(
  await admin.auth.admin.createUser({ email, password, email_confirm: true }),
);
ok(
  await admin
    .from("organizations")
    .insert({ id: org, name: "Expiry exercise" }),
);
ok(
  await admin
    .from("memberships")
    .insert({ user_id: user.id, organization_id: org, role: "field" }),
);
ok(
  await admin
    .from("incidents")
    .insert({
      organization_id: org,
      title: "Expiry exercise",
      timezone: "UTC",
      mode: "exercise",
    }),
);
const outDir = await mkdtemp(join(tmpdir(), "setu-expiry-"));
await build({
  build: { outDir },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(cfg.API_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      cfg.PUBLISHABLE_KEY,
    ),
  },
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
    page.setDefaultTimeout(18000);
    async function login() {
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
    }
    await page.goto(server.resolvedUrls.local[0] + "operations");
    await login();
    await page.getByLabel("Field observation").fill("Held through expiry");
    const access = await page.evaluate(() => {
      const s = Object.keys(localStorage).find((k) =>
        k.endsWith("-auth-token"),
      );
      const v = JSON.parse(localStorage.getItem(s));
      return { token: v.access_token, expiry: v.expires_at };
    });
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "Queue report" }).click();
    await page.getByText("queued", { exact: true }).waitFor();
    ok(await admin.auth.admin.signOut(access.token, "global"));
    const wait = access.expiry * 1000 - Date.now() + 1200;
    assert.ok(wait < 11000);
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
    await page.context().setOffline(false);
    await page.reload();
    await login();
    await page.getByText("accepted", { exact: true }).waitFor();
    assert.equal(
      ok(
        await admin
          .from("field_reports")
          .select("id")
          .eq("organization_id", org),
      ).length,
      1,
    );
    console.log(
      "Verified an expired signed access token and revoked refresh session required reauthentication, then one queued report was accepted.",
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
  await rm(outDir, { recursive: true, force: true });
}
