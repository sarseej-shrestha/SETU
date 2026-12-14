import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/public-demo", { recursive: true });
(async () => {
  const b = await chromium.launch({
    executablePath:
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.on("pageerror", (e) => console.error("page error", e.message));
  try {
    const url = process.argv[2] || "https://setu-development.onrender.com/demo";
    if (new URL(url).hostname === "127.0.0.1")
      await p.route(
        "https://setu-demo-planner.onrender.com/solve",
        async (route) => {
          const response = await fetch(route.request().url(), {
            method: "POST",
            headers: { origin: "https://setu-development.onrender.com" },
            body: route.request().postData(),
            signal: AbortSignal.timeout(120000),
          });
          await route.fulfill({
            status: response.status,
            contentType: "application/json",
            body: await response.text(),
            headers: { "access-control-allow-origin": new URL(url).origin },
          });
        },
      );
    await p.goto(
      process.argv[2] || "https://setu-development.onrender.com/demo",
    );
    p.setDefaultTimeout(12000);
    const button = (n) => p.getByRole("button", { name: n, exact: true });
    const click = async (n) => {
      console.log("step", n);
      await button(n).first().click();
      await p.waitForFunction(
        () =>
          Array.from(document.querySelectorAll("[role=status]")).some(
            (e) => e.textContent === "Accepted by server.",
          ),
        null,
        { timeout: 130000 },
      );
    };
    await p
      .getByRole("heading", { name: "Incident overview", exact: true })
      .waitFor();
    assert.equal(await p.getByLabel("Password", { exact: true }).count(), 0);
    for (const name of [
      "Overview",
      "Forecasts and readiness",
      "Observations",
      "Plans",
      "Assignments",
      "Resources",
      "Recovery",
      "Incident record",
    ])
      assert.ok(
        await p
          .getByRole("navigation", { name: "Workspace sections" })
          .getByRole("link", { name, exact: true })
          .isVisible(),
      );
    const change = p.getByText(/L unmet/).first();
    const prior = await change.innerText();
    await p.getByLabel("People", { exact: true }).fill("80");
    assert.notEqual(await change.innerText(), prior);
    await p.getByLabel("Inspect road segment").selectOption("crossing");
    await p.getByText(/43.4 m from mapped extent/).waitFor();
    await click("Request verification of selected road");
    await click("Accept observation");
    await click("Reject observation");
    await p
      .getByLabel("Accepted evidence for planning")
      .selectOption({ index: 1 });
    await click("Model crossing as clear");
    await click("Compare live policies");
    await p
      .getByRole("heading", { name: "Act immediately", exact: true })
      .first()
      .waitFor();
    await click("Model crossing as uncertain");
    assert.ok(
      !(await button("Approve policy 1").count()) ||
        (await button("Approve policy 1").isDisabled()),
    );
    await click("Compare live policies");
    await p.screenshot({ path: "test-results/public-demo/plan.png" });
    await click("Approve policy 1");
    await click("Record exercise inspection: clear");
    await click("Switch to field operator");
    for (let i = 0; i < 2; i++) {
      await button("Acknowledge").first().click();
      await p.getByText("Accepted by server.", { exact: true }).waitFor();
      await button("Start work").first().click();
      await p.getByText("Accepted by server.", { exact: true }).waitFor();
      await click("Record completion");
    }
    await p.context().setOffline(true);
    await p
      .getByLabel("Progress or outcome note")
      .fill("Offline observation for crossing verification");
    await button("Save observation locally").click();
    await p
      .getByText(/Offline observation for crossing verification · queued/)
      .waitFor();
    await p.context().setOffline(false);
    await p
      .getByText(/Offline observation for crossing verification · accepted/)
      .waitFor();
    await click("Switch to commander");
    await click("Accept observation");

    await click("Start follow-up");
    await click("Verify restoration");
    await click("Close exercise");
    await p
      .getByRole("link", { name: "Download after-action summary" })
      .waitFor();
    const href = await p
      .getByRole("link", { name: "Download after-action summary" })
      .getAttribute("href");
    const record = JSON.parse(decodeURIComponent(href.split(",")[1]));
    assert.equal(
      record.stock_reconciliation.reduce((n, x) => n + x.consumed_ml, 0),
      1500,
    );
    assert.ok(
      record.assessments.some(
        (a) =>
          a.assessment.includes("Asset crossing") && a.status === "resolved",
      ),
    );
    assert.ok(record.decisions.length > 0);
    console.log("Full signed-out lifecycle passed", record.incident);
    await p.screenshot({ path: "test-results/public-demo/closed.png" });
  } catch (e) {
    console.error(e.message);
    console.error(await p.locator("[role=status]").allTextContents());
    throw e;
  } finally {
    await b.close();
  }
})().catch(() => (process.exitCode = 1));
