import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// Only run with dedicated exercise users. Reset creates an isolated new incident.
export async function verifyPilot({
  browser,
  origin,
  api,
  key,
  org,
  commander,
  field,
  onQueued,
  checkpoint,
}) {
  if (checkpoint && !["response", "recovery"].includes(checkpoint))
    throw Error("Choose response or recovery");
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  async function client(account) {
    const c = createClient(api, key, options);
    const r = await c.auth.signInWithPassword(account);
    assert.ifError(r.error);
    return { c, id: r.data.user.id };
  }
  const { c } = await client(commander),
    { c: f, id: fieldId } = await client(field);
  async function rpc(name, body, db = c) {
    const r = await db.rpc(name, { org, ...body });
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
  const { id: incident } = await rpc("reset_robert_exercise", {
    request: randomUUID(),
    variant: "B",
    settings,
  });
  const ctxA = await browser.newContext(),
    ctxB = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    }),
    a = await ctxA.newPage(),
    b = await ctxB.newPage();
  // Record only the signed-in, allowlisted element. All other page contents
  // stay hidden during capture, including roster labels and session controls.
  async function clip(page, selector, name, perform) {
    const dir = process.env.SETU_PRESENTATION_CLIPS;
    if (!dir) return perform?.();
    const element = page.locator(selector).first();
    await element.evaluate((el) =>
      el.scrollIntoView({ block: "start", behavior: "instant" }),
    );
    const style = await page.addStyleTag({
      content: `body * {visibility:hidden!important} ${selector}, ${selector} * {visibility:visible!important} select, input, option, #recovery article p:first-of-type {visibility:hidden!important}`,
    });
    try {
      await element.screenshot({
        path: dir + "/" + name + ".png",
        animations: "disabled",
      });
      await page.screencast.start({
        path: dir + "/" + name + ".webm",
        size: page.viewportSize(),
      });
      try {
        await page.waitForTimeout(1800);
        await perform?.();
        await page.waitForTimeout(2200);
      } finally {
        await page.screencast.stop();
      }
    } finally {
      await style.evaluate((e) => e.remove());
    }
  }
  const click = (page, name) =>
    page.getByRole("button", { name, exact: true }).click();
  const check = async (table, columns) => {
    const r = await c
      .from(table)
      .select(columns)
      .eq("organization_id", org)
      .eq("incident_id", incident);
    assert.ifError(r.error);
    return r.data;
  };
  const state = () => rpc("get_operational_state", { incident });
  async function login(page, user) {
    await page.goto(origin + "/operations?incident=" + incident);
    await page.getByLabel("Email", { exact: true }).fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await click(page, "Sign in");
    await page.getByLabel("Organization", { exact: true }).selectOption(org);
    await page.getByLabel("Active incident").selectOption(incident);
  }
  async function refresh(page) {
    await click(page, "Refresh operational state");
    const d = await state();
    await page
      .getByText(new RegExp("Revision " + d.revision + " ·"))
      .first()
      .waitFor();
  }
  let staleRefreshes = 0;
  async function recoveryClick(page, label) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith("/rpc/recovery_command") &&
          r.request().method() === "POST",
      );
      await click(page, label);
      const r = await response;
      if (r.ok()) return;
      const failure = await r.json();
      assert.equal(failure.message, "stale_revision");
      staleRefreshes++;
      await refresh(page);
      await page
        .locator("#recovery")
        .getByText(/Another operator changed this incident/)
        .waitFor();
    }
    throw Error("Recovery command remained stale after refresh");
  }
  async function until(fn) {
    for (let i = 0; i < 100; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw Error("Expected persisted transition was absent");
  }
  try {
    await login(a, commander);
    await login(b, field);
    for (const page of [a, b]) {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Workspace exceeds viewport",
      );
    }
    const rejected = await f.rpc("field_personnel", { org });
    assert.match(rejected.error.message, /authorization_failure/);
    assert.match(
      (await f.rpc("field_personnel", { org: randomUUID() })).error.message,
      /authorization_failure/,
    );
    await b
      .getByLabel("Field observation")
      .fill("Exercise inspection at the mobile entrance");
    await b
      .getByText("Observation location, time and evidence", { exact: true })
      .click();
    await b.getByLabel("Place or asset").fill("Mobile entrance");
    await b.getByLabel("Latitude", { exact: true }).fill("30.5062");
    await b.getByLabel("Longitude", { exact: true }).fill("-90.361");
    await b
      .getByLabel("Supporting evidence reference")
      .fill("Exercise notebook A");
    await click(b, "Queue report");
    await b.getByText("accepted", { exact: true }).waitFor();
    const [context] = await check(
      "observation_context",
      "report_id,place,latitude,reference",
    );
    assert.equal(context.reference, "Exercise notebook A");
    const other = {
      incident,
      description: "Exercise team disputes crossing access",
      observed_at: null,
      place: "Crossing",
      latitude: null,
      longitude: null,
      reference: "Notebook B",
      conflicts_with: context.report_id,
      request: randomUUID(),
    };
    const receipt = await rpc("submit_observation", other, f);
    assert.deepEqual(await rpc("submit_observation", other, f), receipt);
    assert.match(
      (await f.rpc("submit_observation", { org, ...other, place: "Changed" }))
        .error.message,
      /payload_mismatch/,
    );
    if (checkpoint === "response") {
      assert.equal(
        (await state()).reports.filter((r) => r.review === "pending").length,
        2,
      );
      return { incident, checkpoint };
    }
    async function review() {
      for (const r of (await state()).reports.filter(
        (v) => v.review === "pending",
      )) {
        await refresh(a);
        await a
          .getByLabel("Review rationale", { exact: true })
          .fill("Commander reviewed the exercise notes");
        const row = a.locator("#evidence-" + r.id);
        await click(
          row,
          r.id === receipt.report_id ? "Reject evidence" : "Accept evidence",
        );
        await until(
          async () =>
            (await state()).reports.find((v) => v.id === r.id)?.review ===
            (r.id === receipt.report_id ? "rejected" : "accepted"),
        );
      }
    }
    await review();
    await refresh(a);
    await clip(a, "ul:has(>li[id^=evidence-])", "01-evidence");
    await a
      .getByText("Reassess Robert exercise conditions", { exact: true })
      .click();
    await a.getByLabel("Remaining unserved people").fill("35");
    await a
      .getByLabel("Reassessment basis")
      .fill("Exercise personnel checked start locations and residual demand");
    await a.getByLabel("I confirm available crews").check();
    await click(a, "Save revised planning inputs");
    await until(async () => !!(await state()).input);
    await a.getByLabel("Approval objective").selectOption("water.leximax.v2");
    await click(a, "Request ranked policies");
    if (onQueued) {
      await a.getByText(/Job queued/).waitFor();
      await onQueued();
    }
    await a
      .getByText("Stored run objective · water.leximax.v2")
      .waitFor({ timeout: 125000 });
    await clip(a, "article:has(h4)", "02-policy", () =>
      click(a, "Approve policy 1"),
    );
    await until(
      async () => (await check("stock_reservations", "active")).length > 0,
    );
    const [lot] = await check(
      "stock_reservations",
      "assignment_id,reserved_ml",
    );
    const assignments = await check("assignments", "id,commands");
    const chosen = assignments.find((row) => row.id === lot.assignment_id);
    const article = a.locator("article").filter({
      has: a.getByText(chosen.commands.crew + " · reserved", { exact: true }),
    });
    await a
      .getByLabel("Observation evidence")
      .fill("Scripted inspection result: the observed approach is clear");
    await click(a, "Record clear");
    await until(async () => (await state()).observations.length > 0);
    await article.getByLabel("Field personnel").selectOption(fieldId);
    await article.getByRole("button", { name: "Delegate assignment" }).click();
    await until(async () =>
      (await check("assignments", "assignee")).some(
        (row) => row.assignee === fieldId,
      ),
    );
    await click(b, "Refresh assignments");
    await click(b, "Acknowledge assignment");
    await click(b, "Start assignment");
    const fieldArticle = b
      .locator("article")
      .filter({ has: b.getByRole("button", { name: "Record completion" }) });
    await fieldArticle
      .getByLabel("Outcome evidence")
      .fill("Exercise service interrupted by access review");
    await fieldArticle.getByRole("button", { name: "Report blocker" }).click();
    await until(async () =>
      (await check("observation_context", "progress_kind")).some(
        (row) => row.progress_kind === "blocked",
      ),
    );
    await fieldArticle
      .getByLabel("Outcome evidence")
      .fill("Distribution resumed");
    await clip(b, "article:has(textarea)", "03-field", () =>
      click(fieldArticle, "Report progress"),
    );
    await until(async () =>
      (await check("observation_context", "progress_kind")).some(
        (row) => row.progress_kind === "progress",
      ),
    );
    await fieldArticle.getByLabel("Actual water consumed (mL)").fill("2000");
    await fieldArticle
      .getByLabel("Outcome evidence")
      .fill("Measured exercise consumption 2000 mL");
    await click(fieldArticle, "Record completion");
    await until(async () =>
      (await check("assignments", "state")).some(
        (row) => row.state === "completed",
      ),
    );
    const [stock] = await check("stock_lots", "physical_ml");
    assert.equal(stock.physical_ml, Number(settings.stock_ml.value) - 2000);
    await review();
    await refresh(a);
    await clip(a, "section[aria-label='Resource commitments']", "04-stock");
    await a.getByLabel("Remaining unserved people").fill("15");
    await a.getByLabel("Reassessed crossing").selectOption("clear");
    await a
      .getByLabel("Reassessment basis")
      .fill("Remaining community demand excludes ongoing work");
    await a.getByLabel("I confirm available crews").check();
    await click(a, "Save revised planning inputs");
    await until(async () => (await state()).input?.crews.length === 1);
    const d = await state();
    assert.equal(d.input.crews.length, 1);
    assert.equal(d.input.stock_ml, stock.physical_ml);
    await a.getByLabel("Approval objective").selectOption("water.v1");
    await click(a, "Request ranked policies");
    if (onQueued) {
      await a.getByText(/Job queued/).waitFor();
      await onQueued();
    }
    await a
      .getByText("Stored run objective · water.v1")
      .waitFor({ timeout: 125000 });
    assert.equal((await state()).job.status, "complete");
    const reserved = a
      .locator("article")
      .filter({ has: a.getByRole("button", { name: "Delegate assignment" }) });
    await reserved.getByLabel("Outcome evidence").fill("Exercise stood down");
    await click(reserved, "Cancel assignment");
    await until(async () =>
      (await check("assignments", "state")).some(
        (v) => v.state === "cancelled",
      ),
    );
    await refresh(a);
    await a
      .getByLabel("Damage or need assessment")
      .fill("Inspect access after water distribution");
    await a.getByLabel("Recovery owner").selectOption(fieldId);
    await a.getByLabel("Recovery priority").selectOption("urgent");
    await recoveryClick(a, "Assign recovery task");
    await until(
      async () => (await check("recovery_tasks", "status")).length === 1,
    );
    await a.getByText("Close incident", { exact: true }).click();
    await a.getByLabel("Closure summary").fill("Premature closure check");
    assert.equal(
      await a
        .getByRole("button", { name: "Confirm incident closure" })
        .isDisabled(),
      true,
    );
    await a.getByText("Close incident", { exact: true }).click();
    if (checkpoint === "recovery") return { incident, checkpoint };
    const close = {
      incident,
      operation: "close",
      expected: (await state()).revision,
      outcome: "Complete",
      request: randomUUID(),
    };
    assert.match(
      (await c.rpc("recovery_command", { org, ...close })).error.message,
      /outstanding_work/,
    );
    assert.match(
      (await f.rpc("recovery_command", { org, ...close })).error.message,
      /authorization_failure/,
    );
    await refresh(b);
    await recoveryClick(b, "Start recovery task");
    await b
      .getByLabel("Recovery outcome")
      .fill("Entrance inspection documented in exercise log");
    await recoveryClick(b, "Resolve recovery task");
    await until(
      async () =>
        (await check("recovery_tasks", "status"))[0].status === "resolved",
    );
    await refresh(a);
    await a
      .locator("#recovery")
      .getByText("Entrance inspection documented in exercise log", {
        exact: true,
      })
      .waitFor();
    await a.getByText("Close incident", { exact: true }).click();
    await a
      .getByLabel("Closure summary")
      .fill("Exercise follow-up and stock reconciliation complete");
    await recoveryClick(a, "Confirm incident closure");
    await a
      .getByRole("link", { name: "Export after-action summary" })
      .waitFor();
    await clip(a, "#recovery", "05-closure");
    const downloading = a.waitForEvent("download");
    await a.getByRole("link", { name: "Export after-action summary" }).click();
    const file = await downloading;
    assert.equal(
      file.suggestedFilename(),
      "after-action-" + incident + ".json",
    );
    const doc = JSON.parse(readFileSync(await file.path(), "utf8"));
    assert.equal(doc.incident, incident);
    assert.equal(doc.assessments[0].status, "resolved");
    assert.equal(doc.stock_reconciliation[0].consumed_ml, 2000);
    assert.equal(doc.observation_context.length, 4);
    assert.ok(doc.decisions.length);
    assert.equal(doc.handover.assignments.length, 2);
    assert.match(
      (
        await f.rpc("submit_report", {
          org,
          incident,
          request: randomUUID(),
          description: "Late write",
          observed_at: null,
        })
      ).error.message,
      /incident_closed/,
    );
    return {
      incident,
      revision: doc.revision,
      stale_refreshes: staleRefreshes,
      objective: doc.handover.decision.objective_version,
      reports: doc.reports.length,
      consumed_ml: 2000,
      physical_ml: stock.physical_ml,
      available_crews_on_replan: d.input.crews.length,
      after_action_schema: doc.schema,
    };
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
}

// Same public origin and isolated tenant as the demo rehearsal.
if (
  process.argv[1] &&
  import.meta.url ===
    (await import("node:url")).pathToFileURL(process.argv[1]).href
) {
  const { demoTarget } = await import("./demo-target.mjs");
  const { chromium } = await import("playwright");
  const env = process.env,
    origin = demoTarget(env);
  const browser = await chromium.launch({ executablePath: env.CHROMIUM_PATH });
  try {
    const receipt = await verifyPilot({
      browser,
      checkpoint: env.SETU_PRESENTATION_CHECKPOINT,
      origin,
      api: env.VITE_SUPABASE_URL,
      key: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      org: env.SETU_EXERCISE_ORG,
      commander: {
        email: env.SETU_EXERCISE_EMAIL,
        password: env.SETU_EXERCISE_PASSWORD,
      },
      field: { email: env.SETU_FIELD_EMAIL, password: env.SETU_FIELD_PASSWORD },
    });
    console.log(JSON.stringify(receipt));
  } finally {
    await browser.close();
  }
}
