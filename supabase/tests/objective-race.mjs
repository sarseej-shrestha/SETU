import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

export async function checkObjectiveRace(
  coordinator,
  field,
  incident,
  revision,
  env,
  python,
) {
  const { client, org } = coordinator;
  const args = {
    org,
    incident,
    expected: revision,
    deadline: 300,
    coverage_bp: 10000,
    crew_ids: ["a", "b"],
  };
  const submit = (objective, actor = client) =>
    actor.rpc("compare_objective", {
      ...args,
      objective,
      request: randomUUID(),
    });
  assert.match(
    (await submit("water.unknown")).error.message,
    /unsupported_objective/,
  );
  assert.match(
    (await submit("water.leximax.v2", field.client)).error.message,
    /authorization_failure/,
  );
  async function solve(objective) {
    const j = await submit(objective);
    assert.ifError(j.error);
    execFileSync(python, ["supabase/tests/process_one.py", org], { env });
    const r = await client
      .from("solve_runs")
      .select("id,snapshot,input_hash,result")
      .eq("job_id", j.data.job_id)
      .single();
    assert.ifError(r.error);
    const p = r.data.result.alternatives[0];
    assert.equal(p.decision.input_hash, r.data.input_hash);
    assert.equal(p.decision.objective_version, objective);
    return {
      org,
      incident,
      expected: revision,
      run: r.data.id,
      policy: p.policy_hash,
      objective,
      request: randomUUID(),
    };
  }
  const old = await solve("water.v1"),
    next = await solve("water.leximax.v2");
  const approve = (a) => client.rpc("approve_objective", a);
  assert.match(
    (await approve({ ...next, objective: "water.v1" })).error.message,
    /objective_mismatch/,
  );
  assert.match(
    (await approve({ ...next, policy: old.policy })).error.message,
    /payload_mismatch/,
  );
  const { objective: _, ...legacy } = next;
  assert.match(
    (await client.rpc("approve_policy", legacy)).error.message,
    /objective_mismatch/,
  );
  const [first, last] = await Promise.all([approve(old), approve(next)]);
  assert.ifError(last.error);
  assert.match(first.error.message, /stale_revision/);
  assert.deepEqual((await approve(next)).data, last.data);
  const rows = await client
    .from("assignments")
    .select("decision")
    .eq("incident_id", incident);
  assert.ifError(rows.error);
  assert.equal(rows.data.length, last.data.assignments.length);
  assert.ok(rows.data.length > 0);
  for (const a of rows.data) assert.deepEqual(a.decision, last.data.decision);
  const audit = await client
    .from("audit_events")
    .select("decision")
    .eq("incident_id", incident)
    .eq("event_type", "policy_approved")
    .single();
  assert.ifError(audit.error);
  assert.deepEqual(audit.data.decision, last.data.decision);
  const stock = await client
    .from("stock_reservations")
    .select("reserved_ml")
    .eq("incident_id", incident);
  assert.ifError(stock.error);
  assert.equal(
    stock.data.reduce((a, r) => a + r.reserved_ml, 0),
    10000,
  );
  assert.match(
    (await approve({ ...next, request: randomUUID() })).error.message,
    /stale_revision/,
  );
}
