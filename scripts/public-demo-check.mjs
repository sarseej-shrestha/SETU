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
    await p.goto(
      process.argv[2] || "https://setu-development.onrender.com/demo",
    );
    p.setDefaultTimeout(12000);
    const button = (n) => p.getByRole("button", { name: n, exact: true });
    const click = async (n) => {
      console.log("step", n);
      await button(n).first().click();
      await p
        .getByText("Accepted by server.", { exact: true })
        .waitFor({ timeout: 130000 });
    };
    await click("Start interactive demo");
    await click("Accept observation");
    await click("Reject observation");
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
    await click("Switch to commander");
    await click("Assign recovery follow-up");
    await click("Start follow-up");
    await click("Resolve follow-up");
    await click("Close exercise");
    await p
      .getByRole("link", { name: "Download after-action summary" })
      .waitFor();
    console.log("Full signed-out lifecycle passed");
    await p.screenshot({ path: "test-results/public-demo/closed.png" });
  } catch (e) {
    console.error(e.message);
    console.error(await p.locator("[role=status]").allTextContents());
    throw e;
  } finally {
    await b.close();
  }
})().catch(() => (process.exitCode = 1));
