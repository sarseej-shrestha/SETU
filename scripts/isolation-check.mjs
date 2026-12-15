import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = "https://setu-development.onrender.com/demo";
const b = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const ctxA = await b.newContext();
const ctxB = await b.newContext();
const a = await ctxA.newPage();
const bpage = await ctxB.newPage();
a.setDefaultTimeout(60000);
bpage.setDefaultTimeout(60000);

try {
  await Promise.all([a.goto(url), bpage.goto(url)]);
  await a.getByRole("heading", { name: "Incident overview" }).waitFor();
  await bpage.getByRole("heading", { name: "Incident overview" }).waitFor();
  assert.equal(await a.getByLabel("Password", { exact: true }).count(), 0);
  assert.equal(await bpage.getByLabel("Password", { exact: true }).count(), 0);

  const tokenA = await a.evaluate(() =>
    sessionStorage.getItem("setu-public-demo-v1"),
  );
  const tokenB = await bpage.evaluate(() =>
    sessionStorage.getItem("setu-public-demo-v1"),
  );
  assert.ok(
    tokenA && tokenB && tokenA !== tokenB,
    "sessions must use distinct tokens",
  );

  // Capture A revision and pending observation count before B mutates
  const revA0 = await a.locator(".revision-strip").innerText();
  await a
    .getByRole("button", { name: "Accept observation", exact: true })
    .first()
    .click();
  await a.getByText("Accepted by server.", { exact: true }).waitFor();
  const revA1 = await a.locator(".revision-strip").innerText();
  assert.notEqual(revA0, revA1);

  // B should still have its own pending observations and not reflect A's revision text necessarily
  await bpage
    .getByRole("button", { name: "Refresh exercise", exact: true })
    .click();
  await bpage.getByText("Accepted by server.", { exact: true }).waitFor();
  const pendingB = await bpage
    .getByRole("button", { name: "Accept observation", exact: true })
    .count();
  assert.equal(pendingB, 2, "visitor B must keep independent pending evidence");

  // Refresh A preserves workspace
  await a.reload();
  await a.getByRole("heading", { name: "Incident overview" }).waitFor();
  const tokenA2 = await a.evaluate(() =>
    sessionStorage.getItem("setu-public-demo-v1"),
  );
  assert.equal(tokenA2, tokenA);
  assert.equal(
    await a
      .getByRole("button", { name: "Accept observation", exact: true })
      .count(),
    1,
  );

  // Reset only A
  await a.getByText("Workspace settings").click();
  await a
    .getByRole("button", { name: "Restart exercise", exact: true })
    .click();
  await a.getByText("Accepted by server.", { exact: true }).waitFor();
  assert.equal(
    await a
      .getByRole("button", { name: "Accept observation", exact: true })
      .count(),
    2,
  );
  await bpage
    .getByRole("button", { name: "Refresh exercise", exact: true })
    .click();
  await bpage.getByText("Accepted by server.", { exact: true }).waitFor();
  assert.equal(
    await bpage
      .getByRole("button", { name: "Accept observation", exact: true })
      .count(),
    2,
  );

  // /operations remains gated
  const ops = await ctxA.newPage();
  await ops.goto("https://setu-development.onrender.com/operations");
  await ops.waitForTimeout(1500);
  const hasPassword =
    (await ops.getByLabel(/password/i).count()) > 0 ||
    (await ops.locator('input[type="password"]').count()) > 0 ||
    (await ops
      .getByText(/sign in|log in|password|private operations/i)
      .count()) > 0;
  assert.ok(hasPassword, "/operations must remain authenticated");
  assert.equal(
    await ops.getByRole("navigation", { name: "Workspace sections" }).count(),
    0,
  );

  console.log("Isolation + operations gate passed", {
    tokenA: tokenA.slice(0, 8),
    tokenB: tokenB.slice(0, 8),
  });
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await b.close();
}
