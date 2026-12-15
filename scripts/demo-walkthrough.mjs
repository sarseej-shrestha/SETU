import assert from "node:assert/strict";
import path from "node:path";
import { attachApplication } from "./demo-runtime.mjs";
import { installPresentation, pointTo } from "./demo-presentation.mjs";
export async function walkthrough(
  context,
  record,
  { app, staging, results = [], frames = [] },
) {
  await attachApplication(context, app);
  const videoStarted = Date.now();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(app.target, { waitUntil: "networkidle" });
  await page.locator(".status-strip").waitFor();
  await page
    .getByRole("button", { name: "Reset scenario", exact: true })
    .click();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.evaluate(installPresentation);
  const started = Date.now();
  const videoOffset = (started - videoStarted) / 1000;
  const s = app.scenarios[0],
    damaged = Object.fromEntries(s.disruptions.map((id) => [id, "closed"]));
  const impact = app.analyze(s, damaged),
    plan = app.optimize(s, damaged, 300);
  const metric = (label) =>
    page.locator(`[data-metric="${label}"]`).innerText();
  const nav = (name) => page.getByRole("button", { name, exact: true });
  async function at(seconds) {
    if (record)
      await page.waitForTimeout(
        Math.max(0, started + seconds * 1000 - Date.now()),
      );
  }
  async function caption(title, detail) {
    await page.evaluate(
      ([a, b]) => {
        document.querySelector("#demo-caption strong").textContent = a;
        document.querySelector("#demo-caption span").textContent = b;
      },
      [title, detail],
    );
  }
  async function click(locator) {
    const point = await pointTo(page, locator, record);
    // locator.click performs actionability checks and clicks the same measured center.
    await locator.click({
      position: {
        x: (await locator.boundingBox()).width / 2,
        y: (await locator.boundingBox()).height / 2,
      },
    });
    const pointer = await page.evaluate(() => window.__demoPointer);
    assert.ok(
      Math.abs(pointer.x - point.x) < 3 && Math.abs(pointer.y - point.y) < 3,
      "Cursor and actual click must align",
    );
  }
  async function select(locator, value) {
    await click(locator);
    await locator.selectOption(value);
    await locator.press("Escape");
  }
  async function top() {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  async function visibleMetric(label, value) {
    await page.waitForFunction(
      ([l, v]) =>
        document.querySelector(`[data-metric="${l}"]`)?.textContent === v,
      [label, value],
    );
  }
  async function checkpoint(step, filename) {
    if (record) {
      // Rest over the active navigation icon while viewers read the result.
      await pointTo(
        page,
        page.locator('.console-view[aria-current="page"]'),
        true,
      );
      await page.waitForTimeout(650);
      const cursor = await page.evaluate(() => {
        const el = document.querySelector("#demo-cursor"),
          b = el.getBoundingClientRect();
        return {
          x: b.x,
          y: b.y,
          visible:
            getComputedStyle(el).pointerEvents === "none" &&
            b.x >= 0 &&
            b.y >= 0 &&
            b.right < innerWidth &&
            b.bottom < innerHeight,
        };
      });
      assert.ok(cursor.visible, "Recording cursor must remain in frame");
      const elapsed = (Date.now() - started) / 1000;
      frames.push({
        step,
        elapsed,
        videoTime: elapsed + videoOffset,
        cursor,
        filename,
      });
      if (filename)
        await page.screenshot({ path: path.join(staging, filename) });
    }
    results.push({
      run: record ? "recording" : "rehearsal",
      step,
      elapsed: (Date.now() - started) / 1000,
    });
    console.log(`${record ? "RECORD" : "REHEARSE"}: ${step}`);
  }
  assert.equal(await metric("Essential-service access"), "100%");
  await checkpoint(
    "Normal network: ten communities with both services",
    "01-dashboard.png",
  );
  await at(10);
  await caption(
    "ANTICIPATE — Identify infrastructure exposure",
    "Expand a simulated river corridor; geometric exposure is not a validated flood forecast.",
  );
  await click(nav("Anticipate"));
  await click(page.locator("#severity"));
  await page.locator("#severity").press("Home");
  for (let i = 0; i < 5; i++)
    await page.locator("#severity").press("ArrowRight");
  const low = Number(await metric("Flood-exposed connections"));
  await at(17);
  await pointTo(page, page.locator("#severity"), record);
  await page.locator("#severity").press("End");
  await visibleMetric(
    "Flood-exposed connections",
    String(app.exposure(s, 100).length),
  );
  assert.ok(Number(await metric("Flood-exposed connections")) > low);
  await checkpoint(
    "Exposure increases with severity; no automatic closures",
    "02-anticipate.png",
  );
  await at(25);
  await click(nav("Run simulation"));
  await click(nav("Step 3: Disaster impact"));
  await click(nav("Close guided demo"));
  await visibleMetric("Essential-service access", `${impact.coverage}%`);
  await caption(
    "RESPOND — Analyze disrupted access",
    "Six predefined exercise closures remove edges. Community and service access recalculate from the graph.",
  );
  await click(page.getByLabel("Select infrastructure"));
  await page.getByLabel("Select infrastructure").selectOption("r12");
  await page.getByLabel("Select infrastructure").press("Escape");
  await page.getByText("Override connection", { exact: true }).click();
  await at(31);
  await click(nav("operational"));
  const reopened = app.analyze(s, { ...damaged, r12: "operational" });
  await visibleMetric("Essential-service access", `${reopened.coverage}%`);
  assert.ok(reopened.coverage > impact.coverage);
  await select(page.locator("#origin"), "n2");
  await select(page.locator("#destination"), "n11");
  await click(nav("Calculate route"));
  const route = app.shortestPath(
    s,
    { ...damaged, r12: "operational" },
    "n2",
    "n11",
  );
  assert.ok(
    (await page.locator(".route-result").innerText()).includes(
      `${route.minutes} simulated min`,
    ),
  );
  await at(40);
  await caption(
    "RESPOND — Close a bridge; verify the consequence",
    "North river bridge closes. Its confirmed hospital route disappears and affected communities lose access.",
  );
  await click(nav("closed"));
  await visibleMetric("Essential-service access", `${impact.coverage}%`);
  assert.ok(
    (await page.locator(".route-result").innerText()).includes(
      "No confirmed route",
    ),
  );
  assert.equal(await metric("Infrastructure disruptions"), "6");
  await top();
  await checkpoint(
    "Manual bridge closure changes coverage and makes hospital unreachable",
    "03-respond.png",
  );
  await at(47);
  await page.getByText("Record field report", { exact: true }).click();
  await pointTo(page, page.locator("#incident"), record);
  await page
    .locator("#incident")
    .fill("Exercise: simulated bridge inundation.");
  await pointTo(page, page.locator("#evidence"), record);
  await page
    .locator("#evidence")
    .fill("Tabletop observation — synthetic scenario");
  await click(nav("Record incident"));
  assert.equal(await page.locator(".incident").count(), 1);
  await at(56);
  await caption(
    "RESPOND — Evaluate communities and essential services",
    "The access matrix separates confirmed medical and shelter access for all ten communities.",
  );
  await page
    .getByRole("heading", { name: "Community access matrix" })
    .scrollIntoViewIfNeeded();
  assert.equal(await page.locator(".access-matrix-table tbody tr").count(), 10);
  for (const community of impact.communities) {
    const row = page
      .locator(".access-matrix-table tbody tr")
      .filter({ hasText: community.name });
    assert.equal(
      await row.locator("td").nth(2).innerText(),
      community.hospital ? "Connected" : "No access",
    );
    assert.equal(
      await row.locator("td").nth(3).innerText(),
      community.shelter ? "Connected" : "No access",
    );
  }
  await checkpoint(
    "Ten community medical/shelter rows match graph calculations",
  );
  await at(64);
  await caption(
    "RECOVER — Optimize restoration priorities",
    "Review damaged connections and their standalone gains. Repair combinations can unlock additional access.",
  );
  await click(nav("Recover"));
  await top();
  await page
    .getByRole("heading", { name: "Candidates" })
    .scrollIntoViewIfNeeded();
  assert.equal(await page.locator(".candidate").count(), 6);
  await at(73);
  await caption(
    "RECOVER — Compare a constrained budget",
    "Start with $150k. Exact search evaluates affordable combinations against a severity-first baseline.",
  );
  await click(nav("$150k"));
  await click(nav("Optimize restoration"));
  const small = app.optimize(s, damaged, 150);
  await page
    .getByRole("heading", {
      name: `Restore ${small.best.reconnected} communities`,
      exact: true,
    })
    .waitFor();
  assert.ok(
    (await page.locator(".work-order-table tfoot").innerText()).includes(
      `$${small.best.cost}k`,
    ),
  );
  await page
    .getByText("SETU vs severity-first", { exact: true })
    .scrollIntoViewIfNeeded();
  await checkpoint("$150k constrained plan matches exact search");
  await at(85);
  await caption(
    "RECOVER — Evaluate a $300k restoration plan",
    "Increase resources, rerun the optimizer, and compare calculated costs and communities reconnected.",
  );
  await click(nav("$300k"));
  await click(nav("Optimize restoration"));
  await page
    .getByRole("heading", {
      name: `Restore ${plan.best.reconnected} communities`,
      exact: true,
    })
    .waitFor();
  assert.ok(plan.best.cost <= 300);
  assert.ok(plan.best.metrics.coverage > small.best.metrics.coverage);
  const rows = await page.locator(".repair-row strong").allTextContents();
  assert.deepEqual(
    rows,
    plan.best.ids.map((id) => s.roads.find((r) => r.id === id).name),
  );
  await page
    .getByText("SETU vs severity-first", { exact: true })
    .scrollIntoViewIfNeeded();
  const comparison = await page.locator(".comparison").innerText();
  assert.ok(comparison.includes(`+${plan.baseline.reconnected} communities`));
  assert.ok(comparison.includes(`+${plan.best.reconnected} communities`));
  await checkpoint(
    "Real optimizer recommendations and severity baseline verified",
    "04-recover.png",
  );
  await at(103);
  await caption(
    "RECOVER — Apply the calculated intervention",
    `The recommended repairs cost $${plan.best.cost}k. Applying them reopens edges and consumes the budget.`,
  );
  await click(nav("Apply recommended plan"));
  await visibleMetric(
    "Essential-service access",
    `${plan.best.metrics.coverage}%`,
  );
  assert.equal(await page.locator("#budget").inputValue(), "300");
  assert.equal(
    await page.locator(".candidate").count(),
    6 - plan.best.ids.length,
  );
  await top();
  await checkpoint(
    "Applied intervention: higher connectivity and remaining budget verified",
  );
  await at(116);
  await click(nav("Overview"));
  await top();
  await caption(
    "AFTER — Connectivity improvement calculated",
    "Disruptions identified · communities and services evaluated · restoration alternatives compared",
  );
  assert.equal(await metric("Essential-service access"), "100%");
  await page
    .getByRole("heading", { name: "Recovery impact" })
    .scrollIntoViewIfNeeded();
  await checkpoint(
    "Calculated before-and-after service access",
    "05-results.png",
  );
  await at(130);
  await top();
  await pointTo(page, page.locator(".brand"), record);
  await caption(
    "SETU — Predict. Protect. Recover.",
    "2026 Nexus Louisiana Technology Cup · Planning prototype · Synthetic data · Engineering review required",
  );
  await checkpoint("Clean closing dashboard and SETU title");
  await at(140);
  assert.deepEqual(errors, [], "No page or console errors allowed");
  const clicks = await page.evaluate(() => window.__demoPointer.clicks);
  assert.ok(clicks.length >= 15, "Real pointer events must reach controls");
  return { page, expected: { impact, plan, small }, clicks, started };
}
