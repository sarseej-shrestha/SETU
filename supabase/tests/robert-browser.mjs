import { checkObjectiveRace } from "./objective-race.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

export async function checkRegional(page, coordinator, field, env, python) {
  execFileSync(python, ["regions/robert-v1/package.py", "--install"], { env });
  const settings = Object.fromEntries(
    readFileSync("regions/robert-v1/setup.csv", "utf8")
      .trim()
      .split("\n")
      .slice(1)
      .map((line) => {
        const [key, value, unit, provenance, source, date] = line.split(",");
        return [key, { value, unit, provenance, source, date }];
      }),
  );
  const body = {
    org: coordinator.org,
    request: randomUUID(),
    settings,
    variant: "A",
  };
  const fresh = await coordinator.client.rpc("reset_robert_exercise", body);
  assert.ifError(fresh.error);
  assert.deepEqual(
    (await coordinator.client.rpc("reset_robert_exercise", body)).data,
    fresh.data,
  );
  assert.match(
    (await field.client.rpc("reset_robert_exercise", body)).error.message,
    /authorization_failure/,
  );
  await checkObjectiveRace(
    coordinator,
    field,
    fresh.data.id,
    fresh.data.revision,
    env,
    python,
  );
  const stale = await coordinator.client.rpc("reset_robert_exercise", {
    ...body,
    request: randomUUID(),
  });
  assert.ifError(stale.error);
  const key = { org: coordinator.org, incident: stale.data.id };
  const job = await coordinator.client.rpc("compare_objective", {
    ...key,
    expected: stale.data.revision,
    request: randomUUID(),
    coverage_bp: 9000,
    deadline: 300,
    crew_ids: ["a", "b"],
    objective: "water.leximax.v2",
  });
  assert.ifError(job.error);
  execFileSync(python, ["supabase/tests/process_one.py", coordinator.org], {
    env,
  });
  const solved = await coordinator.client
    .from("solve_runs")
    .select("id,result")
    .eq("job_id", job.data.job_id)
    .single();
  assert.ifError(solved.error);
  const report = await coordinator.client.rpc("submit_report", {
    ...key,
    request: randomUUID(),
    description: "Exercise crossing update",
    observed_at: null,
  });
  assert.ifError(report.error);
  const review = await coordinator.client.rpc("review_evidence", {
    ...key,
    request: randomUUID(),
    expected: report.data.revision,
    evidence: report.data.report_id,
    decision: "accepted",
    reason: "Changed inputs",
  });
  assert.ifError(review.error);
  for (const expected of [stale.data.revision, review.data.revision]) {
    const denied = await coordinator.client.rpc("approve_objective", {
      ...key,
      expected,
      request: randomUUID(),
      run: solved.data.id,
      policy: solved.data.result.alternatives[0].policy_hash,
      objective: "water.leximax.v2",
    });
    assert.match(denied.error.message, /stale_revision/);
  }
  const bad = await coordinator.client.rpc("reset_robert_exercise", {
    ...body,
    request: randomUUID(),
    settings: {
      ...settings,
      people: { ...settings.people, provenance: "unknown" },
    },
  });
  assert.match(bad.error.message, /missing_inputs/);
  await page
    .getByText("Start a fresh regional exercise", { exact: true })
    .click();
  await page.getByLabel("Matched exercise variant").selectOption("B");
  await page
    .getByRole("button", { name: "Create fresh Robert exercise" })
    .click();
  await page.getByText(/reception · 80 people/).waitFor();
  await page.getByRole("button", { name: "Request ranked policies" }).click();
  await page.getByText(/Job queued/).waitFor();
  execFileSync(python, ["supabase/tests/process_one.py", coordinator.org], {
    env,
  });
  await page.getByText("Objectives on this solve snapshot").waitFor();
  await page
    .getByText("Compare both priorities on these inputs", { exact: true })
    .click();
  await page.getByText("water.leximax.v2", { exact: true }).waitFor();
  assert.equal(
    await page
      .locator("li")
      .filter({ hasText: /^(travel|inspection|demand|capacity) (75|125)%/ })
      .count(),
    8,
  );
  await page.getByLabel("Approval objective").selectOption("water.leximax.v2");
  assert.equal(
    await page
      .getByRole("button", { name: "Approve policy 1", exact: true })
      .isDisabled(),
    true,
  );
  await page.getByRole("button", { name: "Request ranked policies" }).click();
  await page.getByText(/Job queued/).waitFor();
  execFileSync(python, ["supabase/tests/process_one.py", coordinator.org], {
    env,
  });
  await page.getByText("Stored run objective · water.leximax.v2").waitFor();
  await page
    .getByRole("button", { name: "Approve policy 1", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Capture handover revision 3", exact: true })
    .click();
  await page.locator(".print-handover").getByText(/ODbL/).waitFor();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download matched exercise packet" })
    .click();
  const file = await download;
  const bytes = readFileSync(await file.path());
  assert.equal(
    file.suggestedFilename(),
    "robert-B-r3-" + createHash("sha256").update(bytes).digest("hex") + ".json",
  );
  const packet = JSON.parse(bytes);
  assert.equal(packet.variant, "B");
  assert.equal(packet.decision.objective_version, "water.leximax.v2");
  assert.equal(packet.decision.data_mode, "exercise");
  assert.equal(packet.decision.input_revision, 2);
  assert.equal(packet.policy.policy_hash, packet.decision.policy_hash);
  assert.ok(
    packet.assignments.length > 0 &&
      packet.assignments.every(
        (a) => a.decision.input_hash === packet.decision.input_hash,
      ),
  );
  await page
    .locator(".print-handover")
    .getByText("water.leximax.v2 · exercise · input revision 2")
    .waitFor();
  assert.ok(!bytes.includes(coordinator.id));
  await page.getByText("Timed handover exercise", { exact: true }).click();
  await page.getByRole("button", { name: "Reveal timed task" }).click();
  await page.getByRole("button", { name: "Record answer submitted" }).click();
  assert.match(
    decodeURIComponent(
      await page.getByText("Download coded trial").getAttribute("href"),
    ),
    /P1,rehearsal,B/,
  );
  const another = await coordinator.client.rpc("create_incident", {
    org: coordinator.org,
    request: randomUUID(),
    title: "Input setup check",
    timezone: "America/Chicago",
    mode: "exercise",
  });
  assert.ifError(another.error);
  await page.reload();
  await page.getByLabel("Active incident").selectOption(another.data.id);
  await page
    .getByText("Robert sector · regional setup and readiness", { exact: true })
    .click();
  await page
    .getByLabel("Import CSV")
    .setInputFiles("regions/robert-v1/setup.csv");
  await page.getByText(/CSV loaded/).waitFor();
  await page
    .getByLabel("Import GeoJSON")
    .setInputFiles("regions/robert-v1/locations.geojson");
  await page.getByText(/GeoJSON loaded/).waitFor();
  await page.getByLabel("Value for people").fill("91");
  await page.getByRole("button", { name: "Prepare Robert exercise" }).click();
  await page.getByText(/reception · 91 people/).waitFor();
  console.log(
    "Regional setup, provenance imports, matched reset, scoped RPC, worker objectives, eight sensitivity trials, approval, handover and coded timer verified.",
  );
}
