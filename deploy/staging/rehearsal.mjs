// Run from the repository root with the exercise accounts from the secret store.
import assert from "node:assert/strict";
import { demoTarget } from "./demo-target.mjs";
import { chromium } from "playwright";
import { exerciseSmoke } from "./smoke.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const e = process.env;
const origin = demoTarget(e);
const dir = resolve(process.argv[2]);
const fallback = process.argv.includes("--fallback");
const paced = process.argv.includes("--paced");
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: e.CHROMIUM_PATH });
const record = process.argv.includes("--record");
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  ...(record
    ? { recordVideo: { dir, size: { width: 1280, height: 800 } } }
    : {}),
});
if (record)
  await ctx.addInitScript(() => {
    // Keep inputs interactive for login while preventing their contents from appearing.
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        const style = document.createElement("style");
        style.textContent =
          'input[type="password"],input[type="email"] {color:transparent !important;caret-color:transparent !important}';
        document.head.append(style);
      },
      { once: true },
    );
  });
const page = await ctx.newPage();
const log = { origin, fallback, checkpoints: [] };
let start;
const screens = {
  evidence: ["Robert sector · regional setup and readiness", 0],
  compare: ["Compare policies", 50],
  ranked: ["Stored run objective · water.leximax.v2", 100],
  reserve: ["Delegate assignment", 155],
  field: ["Acknowledge assignment", 205],
  handover: ["water.leximax.v2 · exercise · input revision 2", 265],
};
try {
  await exerciseSmoke({
    page,
    origin,
    org: e.SETU_EXERCISE_ORG,
    api: e.VITE_SUPABASE_URL,
    key: e.VITE_SUPABASE_PUBLISHABLE_KEY,
    commander: {
      email: e.SETU_EXERCISE_EMAIL,
      password: e.SETU_EXERCISE_PASSWORD,
    },
    field: { email: e.SETU_FIELD_EMAIL, password: e.SETU_FIELD_PASSWORD },
    fallback,
    async checkpoint(name, { incident, client }) {
      start ??= performance.now();
      log.incident = incident;
      if (name === "reserve") {
        async function rows(table, columns) {
          const r = await client
            .from(table)
            .select(columns)
            .eq("organization_id", e.SETU_EXERCISE_ORG)
            .eq("incident_id", incident);
          assert.ifError(r.error);
          return r.data;
        }
        const jobs = await rows("solve_jobs", "id,status,lease_owner,attempts");
        assert.equal(jobs.length, 1);
        const [job] = jobs;
        assert.equal(job.status, "complete");
        assert.equal(
          job.lease_owner,
          fallback ? "setu_stage_solver" : "setu_demo_host_solver",
        );
        const runs = await rows("solve_runs", "id,job_id");
        assert.equal(runs.length, 1);
        assert.equal(runs[0].job_id, job.id);
        const crews = await rows("resource_reservations", "resource_id,active");
        const stock = await rows("stock_reservations", "reserved_ml,active");
        assert.equal(
          new Set(
            crews.filter((row) => row.active).map((row) => row.resource_id),
          ).size,
          2,
        );
        const reserved_ml = stock
          .filter((row) => row.active)
          .reduce((total, row) => total + row.reserved_ml, 0);
        assert.equal(reserved_ml, 10000);
        log.approval = {
          job: job.id,
          run: runs[0].id,
          worker: job.lease_owner,
          attempts: job.attempts,
          crews: 2,
          reserved_ml,
        };
      }
      const [label, seconds] = screens[name];
      if (paced)
        await wait(Math.max(0, seconds * 1000 - (performance.now() - start)));
      const target =
        name === "handover"
          ? page.locator(".print-handover")
          : page.getByText(label, { exact: true }).first();
      if (name === "evidence") await target.click();
      await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
      // Capture the signed-in steps only. Login and credential entry are excluded.
      await page.screenshot({ path: resolve(dir, name + ".png") });
      log.checkpoints.push({
        name,
        seconds: Math.round((performance.now() - start) / 100) / 10,
      });
      console.log(name, log.checkpoints.at(-1).seconds);
      if (record && !paced) await wait(4500);
      if (name === "handover" && paced) await wait(30000);
    },
  });
  log.elapsed_seconds = Math.round((performance.now() - start) / 100) / 10;
  await writeFile(
    resolve(dir, "rehearsal.json"),
    JSON.stringify(log, null, 2) + "\n",
  );
} finally {
  await ctx.close();
  if (record) await page.video().saveAs(resolve(dir, "workflow.webm"));
  await browser.close();
}
