import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export async function corridorWorkflow({
  browser,
  origin,
  api,
  key,
  org,
  commander,
  field,
  onQueued,
  captureAssignment,
}) {
  const document = JSON.parse(
    readFileSync(
      new URL("../../public/exercises/melamchi-corridor.json", import.meta.url),
    ),
  );
  async function session(user) {
    const db = createClient(api, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const login = await db.auth.signInWithPassword(user);
    assert.ifError(login.error);
    return { db, id: login.data.user.id };
  }
  const { db } = await session(commander),
    f = await session(field);
  async function rpc(name, args, client = db) {
    const r = await client.rpc(name, { org, ...args });
    assert.ifError(r.error);
    return r.data;
  }
  const invalid = {
    ...document,
    locations: document.locations.slice().reverse(),
  };
  assert.match(
    (await db.rpc("preview_corridor", { org, document: invalid })).error
      .message,
    /Disconnected/,
  );
  const missing = structuredClone(document);
  delete missing.sources.stock;
  assert.match(
    (await db.rpc("preview_corridor", { org, document: missing })).error
      .message,
    /stock/,
  );
  assert.match(
    (
      await db.rpc("import_corridor", {
        org,
        document,
        confirmed: false,
        request: randomUUID(),
      })
    ).error.message,
    /confirm/i,
  );
  for (const [client, tenant] of [
    [f.db, org],
    [db, randomUUID()],
  ]) {
    assert.match(
      (
        await client.rpc("import_corridor", {
          org: tenant,
          document,
          confirmed: true,
          request: randomUUID(),
        })
      ).error.message,
      /authorization_failure/,
    );
  }
  const a = await browser.newPage(),
    b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  async function login(p, user, inc = "") {
    await p.goto(origin + "/operations" + (inc ? "?incident=" + inc : ""));
    await p.getByLabel("Email", { exact: true }).fill(user.email);
    await p.getByLabel("Password").fill(user.password);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.getByLabel("Organization", { exact: true }).selectOption(org);
  }
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  try {
    await login(a, commander);
    await a
      .getByText("Import a water corridor exercise", { exact: true })
      .click();
    await a
      .getByLabel("Exercise JSON file")
      .setInputFiles(
        new URL(
          "../../public/exercises/melamchi-corridor.json",
          import.meta.url,
        ).pathname,
      );
    await click(a, "Preview corridor");
    const imported = a
      .locator("details")
      .filter({
        has: a
          .locator("summary")
          .filter({ hasText: /^Import a water corridor exercise$/ }),
      })
      .first();
    await imported.getByRole("button", { name: "3 · Water entrance" }).click();
    await imported.getByText("Service destination in this exercise.").waitFor();
    for (const [pack, limit] of [
      ["10 L pack", "Exceeds limit"],
      ["5 L pack", "Fits carrier"],
    ])
      await imported
        .locator(".pack-row")
        .filter({ hasText: pack })
        .getByText(limit)
        .waitFor();
    await a.getByLabel("I reviewed the source dates").check();
    const receipt = a.waitForResponse(
      (r) =>
        r.url().endsWith("/rpc/import_corridor") &&
        r.request().method() === "POST",
    );
    await click(a, "Create corridor exercise");
    const response = await receipt;
    assert.ok(response.ok(), await response.text());
    const { id: incident, revision } = await response.json();
    const state = () => rpc("get_operational_state", { incident });
    const s = await state();
    assert.equal(s.input.district, "imported-corridor.v1");
    await a.getByLabel("Approval objective").selectOption("water.leximax.v2");
    await click(a, "Request ranked policies");
    if (onQueued) {
      await a.getByText(/Job queued/).waitFor();
      await onQueued();
    }
    await a
      .getByText("Stored run objective · water.leximax.v2", { exact: true })
      .waitFor({ timeout: 120000 });
    const old = (await state()).run;
    // Explicit supersession before approval invalidates the earlier run.
    const revised = { ...document, people: 36 };
    await rpc("import_corridor", {
      document: revised,
      confirmed: true,
      incident,
      expected: revision,
      request: randomUUID(),
    });
    assert.match(
      (
        await db.rpc("approve_objective", {
          org,
          incident,
          run: old.id,
          policy: old.result.alternatives[0].policy_hash,
          expected: revision,
          objective: "water.leximax.v2",
          request: randomUUID(),
        })
      ).error?.message ?? "",
      /stale_revision|stale_solve/,
    );
    await click(a, "Refresh operational state");
    await a.getByText(/36 people at the group point/).waitFor();
    await click(a, "Request ranked policies");
    if (onQueued) {
      await a.getByText(/Job queued/).waitFor();
      await onQueued();
    }
    await a
      .getByRole("button", { name: "Approve policy 1", exact: true })
      .click();
    await a
      .getByLabel("Observation evidence")
      .fill("Exercise inspection cleared the second leg");
    await click(a, "Record clear");
    const article = a
      .locator("article")
      .filter({ has: a.getByText("carrier · reserved", { exact: true }) });
    await article.getByLabel("Field personnel").selectOption(f.id);
    await click(article, "Delegate assignment");
    await login(b, field, incident);
    await b
      .getByRole("button", { name: "Acknowledge assignment", exact: true })
      .waitFor();
    await b
      .locator(".field-order")
      .getByText("Recorded inspection · clear")
      .waitFor();
    await b
      .locator(".field-order")
      .getByText(/5 L water load/)
      .waitFor();
    if (captureAssignment) await captureAssignment(b);
    await click(b, "Acknowledge assignment");
    await click(b, "Start assignment");
    const work = b
      .locator("article")
      .filter({ has: b.getByRole("button", { name: "Record completion" }) });
    await work.getByLabel("Actual water consumed (mL)").fill("1500");
    await work
      .getByLabel("Outcome evidence")
      .fill("Exercise manifest: distributed 1.5 L");
    await click(work, "Record completion");
    await b.getByText("carrier · completed", { exact: true }).waitFor();
    const final = await state();
    assert.equal(final.stock[0].physical_ml, 8500);
    assert.equal(final.stock[0].reserved_ml, 0);
    assert.equal(
      final.assignments.find((r) => r.commands.crew === "carrier").assignee,
      f.id,
    );
    await click(a, "Refresh operational state");
    for (const [label, value] of [
      ["Physically on hand", "8,500 mL"],
      ["Reserved", "0 mL"],
      ["Available to assign", "8,500 mL"],
      ["Consumed", "1,500 mL"],
    ])
      await a
        .locator(".ledger dl > div")
        .filter({ has: a.getByText(label, { exact: true }) })
        .getByText(value, { exact: true })
        .waitFor();
    await click(a, "Capture handover revision " + final.revision);
    const link = a.getByRole("link", {
      name: "Download resource-request worksheet",
    });
    await link.waitFor();
    const worksheet = JSON.parse(
      decodeURIComponent(
        (await link.getAttribute("href")).split(",").slice(1).join(","),
      ),
    );
    assert.equal(worksheet.stock_ml[0].physical_ml, 8500);
    assert.equal(worksheet.incident_id, incident);
    return {
      incident,
      revision: final.revision,
      geography: document.title,
      stock_ml: 8500,
      reserved_ml: 0,
      reported_ml: 1500,
      objective: old.result.decision.objective_version,
      approved_pack_ml: final.assignments.flatMap((x) =>
        x.commands.branches.flatMap(([, cs]) =>
          cs.filter((c) => c.load_ml).map((c) => c.load_ml),
        ),
      )[0],
      worksheet: worksheet.format,
    };
  } finally {
    await a.close();
    await b.close();
  }
}
