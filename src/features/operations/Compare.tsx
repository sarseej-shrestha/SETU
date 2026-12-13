import CorridorImport from "./CorridorImport";
import Recovery from "./Recovery";
import IncidentMap from "./IncidentMap";
import StudyTask from "./StudyTask";
import RegionalSetup, {
  RegionalComparison,
  type Analysis,
} from "./RegionalSetup";
import EvidencePanel from "./EvidencePanel";
import Handover from "./Handover";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
type Cmd = {
  crew: string;
  action: string;
  start_s: number;
  finish_s: number;
  load_ml: number;
};
type Policy = {
  policy_hash: string;
  initial: Cmd[];
  branches: [string, Cmd[]][];
  metrics: [
    string,
    string,
    {
      coverage: string;
      loss_people_hours: string;
      cost: number;
      residual_by_origin?: [string, string][];
      coverage_shortfall?: string;
    },
  ][];
};
export type Decision = {
  objective_version: string;
  input_revision: number;
  engine_revision: string;
  data_mode: string;
  input_hash: string;
  run_id: string;
  policy_hash: string;
};
export type State = {
  title: string;
  timezone: string;
  mode: string;
  revision: number;
  prepared: boolean;
  reports: {
    id: string;
    received: string;
    description: string;
    review: string;
  }[];
  restrictions: { edge_id: string; reason: string }[];
  input: null | {
    district: string;
    horizon_s: number;
    deadline_s: number;
    coverage_basis_points: number;
    stock_ml: number;
    crews: { id: string; available_s: number }[];
    assumptions: string[];
    access_groups: string[][];
    services: {
      origin: string;
      people: number;
      rate_ml_h: number;
      throughput_ml_h: number;
    }[];
  };
  job: null | {
    id: string;
    status: string;
    attempts: number;
    revision: number;
  };
  run: null | {
    id: string;
    revision: number;
    job_id: string;
    input_hash: string;
    clock: string;
    assumptions: string[];
    result: {
      status: string;
      decision?: Omit<Decision, "run_id" | "policy_hash">;
      exercise_comparison?: Analysis;
      reason: string;
      evaluated: number;
      alternatives: Policy[];
    };
  };
  assignments: {
    id: string;
    decision?: Decision;
    resource_id: string;
    assignee: string | null;
    state: string;
    outcome: string | null;
    policy_hash: string;
    run_id: string;
    commands: { crew: string; initial: Cmd[]; branches: [string, Cmd[]][] };
  }[];
  observations: {
    run_id: string;
    policy_hash: string;
    outcome: string;
    source_note: string;
  }[];
  stock: { lot: string; physical_ml: number; reserved_ml: number }[];
};
function quantity(value: string, scale = 1) {
  const [a, b = "1"] = String(value).split("/");
  return ((Number(a) / Number(b)) * scale).toFixed(2);
}
const commands = (cs: Cmd[]) =>
  cs
    .map(
      (c) =>
        c.crew +
        " · " +
        c.action +
        " (" +
        c.start_s +
        "–" +
        c.finish_s +
        " s, " +
        c.load_ml +
        " mL)",
    )
    .join(", ") || "Wait or continue committed work";
export default function Compare({
  db,
  scope,
  coordinator,
}: {
  db: SupabaseClient;
  scope: Scope;
  coordinator: boolean;
}) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [objective, setObjective] = useState("water.v1");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [remaining, setRemaining] = useState(""),
    [access, setAccess] = useState("temporary"),
    [basis, setBasis] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const query = useQuery<State>({
    queryKey: ["incident-state", scope.user, scope.org, scope.incident],
    queryFn: async () => {
      const r = await db.rpc("get_operational_state", {
        org: scope.org,
        incident: scope.incident,
      });
      if (r.error || !r.data)
        throw new Error(r.error?.message ?? "Incident unavailable");
      return r.data;
    },
    refetchInterval: (q) =>
      ["queued", "leased"].includes(q.state.data?.job?.status ?? "")
        ? 1500
        : false,
    retry: 1,
  });
  useEffect(() => {
    const update = () => {
      void query.refetch();
    };
    window.addEventListener("setu-sync", update);
    return () => window.removeEventListener("setu-sync", update);
  }, [query.refetch]);
  const packageQuery = useQuery({
    queryKey: [
      "region-package",
      scope.user,
      scope.org,
      scope.incident,
      query.data?.prepared,
    ],
    enabled: !!query.data?.prepared,
    queryFn: async () => {
      const { data, error } = await db
        .from("planning_inputs")
        .select("region:snapshot->>region_package")
        .eq("organization_id", scope.org)
        .eq("incident_id", scope.incident)
        .order("input_revision", { ascending: false })
        .limit(1);
      if (error) throw error;
      return data?.[0]?.region ?? null;
    },
  });
  const regional =
    packageQuery.data === "robert.v1" ||
    query.data?.input?.district === "robert-exercise.v1";
  const d = query.data;
  const plannerUrl = import.meta.env.VITE_DEMO_PLANNER_URL as
    string | undefined;
  const localFallback =
    new URLSearchParams(location.search).get("planner") === "local";
  const onDemand = Boolean(
    plannerUrl &&
    !localFallback &&
    d?.mode === "exercise" &&
    (d.input?.district === "robert-exercise.v1" ||
      d.input?.district === "imported-corridor.v1"),
  );
  async function wake(job: string) {
    setMsg(
      "Request saved. Waking the exercise planner and waiting for ranked policies…",
    );
    const ticket = await db.rpc("issue_demo_wake", {
      org: scope.org,
      incident: scope.incident,
      job,
    });
    if (ticket.error)
      throw Error(
        "Check the latest job status, then retry if it is still queued.",
      );
    const response = await fetch(plannerUrl + "/solve", {
      method: "POST",
      body: ticket.data,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(120000),
    });
    if (response.status === 429)
      throw Error(
        "Planner request limit reached. Wait one minute, then retry this job.",
      );
    if (!response.ok)
      throw Error("Planner wake did not complete. Retry the queued job.");
    const result = await response.json();
    setMsg(
      result.status === "ranked"
        ? "Planner ready. Ranked policies saved."
        : "Check the stored job status.",
    );
  }
  async function retryWake(job: string) {
    setBusy(true);
    try {
      await wake(job);
    } catch {
      setMsg(
        "Wake interrupted. Retry the same job or start the fallback worker.",
      );
    } finally {
      setBusy(false);
      void query.refetch();
    }
  }
  async function rpc(name: string, args: Record<string, unknown>) {
    if (!navigator.onLine) {
      setMsg("Server confirmation requires a connection.");
      return;
    }
    setBusy(true);
    try {
      const r = await db.rpc(name, {
        org: scope.org,
        incident: scope.incident,
        request: crypto.randomUUID(),
        ...args,
      });
      setMsg(r.error?.message ?? "Accepted by server");
      if (
        !r.error &&
        onDemand &&
        name === "compare_objective" &&
        r.data?.job_id
      ) {
        await query.refetch();
        await wake(r.data.job_id);
      }
      await query.refetch();
      window.dispatchEvent(new Event("setu-assignments"));
    } catch (error) {
      setMsg(
        error instanceof Error &&
          error.message.startsWith("Planner request limit")
          ? error.message
          : "Request interrupted. Refresh job status and retry the queued job if needed.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!d)
    return (
      <p role="status">
        {query.error?.message ??
          (navigator.onLine
            ? "Loading operational state…"
            : "Operational comparison requires a connection.")}
      </p>
    );
  const input = d.input,
    run = d.run;
  return (
    <section>
      <h2>Incident operations</h2>
      {d.mode === "exercise" && coordinator && (
        <StudyTask
          initialVariant={d.title === "Robert handover B" ? "B" : "A"}
        />
      )}
      <p>
        Revision {d.revision} · {d.timezone} · {d.mode}
      </p>
      <button onClick={() => void query.refetch()}>
        Refresh operational state
      </button>
      <p role="status">{msg}</p>
      <p role="status">
        {query.isFetching
          ? "Refreshing operational state…"
          : "Showing server-confirmed revision " +
            d.revision +
            ". Refresh after a teammate acts."}
      </p>
      <nav aria-label="Incident sections">
        <a href="#incident-evidence">Evidence</a> ·{" "}
        <a href="#incident-planning">Response planning</a> ·{" "}
        <a href="#incident-field">Field execution</a> ·{" "}
        <a href="#recovery">Recovery</a>
      </nav>
      <p>
        {!coordinator
          ? "Open Field execution to submit an observation or check your assignment."
          : d.reports.some((r) => r.review === "pending")
            ? "Next: review pending evidence and record your rationale."
            : ["queued", "leased"].includes(d.job?.status ?? "")
              ? "Planning is underway. Wait for a stored result before approving."
              : d.assignments.some(
                    (a) => !["completed", "cancelled"].includes(a.state),
                  )
                ? "Next: check committed crews, inspection outcomes and field acknowledgments."
                : d.assignments.length
                  ? "Next: reconcile remaining needs and open Recovery for follow-up."
                  : run && run.revision === d.revision
                    ? "Next: compare ranked policies and approve only if the assumptions hold."
                    : "Next: check regional inputs and resource availability before requesting ranked policies."}
      </p>
      <h3 id="incident-evidence">Evidence timeline</h3>
      <IncidentMap
        db={db}
        scope={scope}
        regional={regional}
        revision={d.revision}
      />
      {d.reports.length === 0 ? (
        <p>No field reports.</p>
      ) : (
        <>
          <label>
            Review rationale
            <input value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <ul>
            {d.reports.map((r) => (
              <li id={"evidence-" + r.id} key={r.id}>
                {r.description} · {r.review} ·{" "}
                {new Date(r.received).toLocaleString("en", {
                  timeZone: d.timezone,
                })}
                {coordinator &&
                  r.review === "pending" &&
                  ["accepted", "rejected"].map((decision) => (
                    <button
                      key={decision}
                      disabled={busy || !reason.trim()}
                      onClick={() =>
                        void rpc("review_evidence", {
                          evidence: r.id,
                          expected: d.revision,
                          decision,
                          reason,
                        })
                      }
                    >
                      {decision === "accepted"
                        ? "Accept evidence"
                        : "Reject evidence"}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <EvidencePanel
        db={db}
        scope={scope}
        state={d}
        coordinator={coordinator}
      />
      <h3>Reviewed restrictions</h3>
      {d.restrictions.length ? (
        d.restrictions.map((r) => (
          <p key={r.edge_id}>
            {r.edge_id} · {r.reason}
          </p>
        ))
      ) : (
        <p>No confirmed restrictions recorded.</p>
      )}
      {(regional || (d.mode === "exercise" && !d.prepared && coordinator)) && (
        <RegionalSetup
          state={d}
          coordinator={coordinator}
          busy={busy}
          apply={(settings, trajectory) =>
            void rpc("prepare_robert_exercise", {
              settings,
              trajectory,
              expected: d.revision,
            })
          }
        />
      )}
      {packageQuery.data === "corridor.v1" &&
        coordinator &&
        !d.assignments.length && (
          <CorridorImport
            db={db}
            org={scope.org}
            current={{ id: scope.incident, revision: d.revision }}
            onSaved={() => void query.refetch()}
          />
        )}
      <h3 id="incident-planning">Compare policies</h3>
      {input?.services.map((site) => (
        <p key={site.origin}>
          {site.people} people at the {site.origin} point. At the exercise rate
          of {site.rate_ml_h} mL/person/hour, full service for {input.horizon_s}{" "}
          seconds would use{" "}
          {((site.people * site.rate_ml_h * input.horizon_s) / 3600000).toFixed(
            2,
          )}{" "}
          L. The dispatch lot has {input.stock_ml / 1000} L in this snapshot.
          Staffed capacity {site.throughput_ml_h / 1000} L/h. Actual
          distribution is recorded separately.
        </p>
      ))}
      {coordinator && d.mode === "exercise" && regional && (
        <details>
          <summary>Reassess Robert exercise conditions</summary>
          <p>
            Committed crews and promised stock are excluded. Enter remaining
            demand outside ongoing assignments.
          </p>
          <label>
            Remaining unserved people
            <input
              type="number"
              min={1}
              max={500}
              value={remaining}
              onChange={(e) => setRemaining(e.target.value)}
            />
          </label>
          <label>
            Reassessed crossing
            <select value={access} onChange={(e) => setAccess(e.target.value)}>
              <option value="temporary">
                Possible closure for 240 seconds
              </option>
              <option value="sustained">Possible sustained closure</option>
              <option value="clear">Open throughout</option>
            </select>
          </label>
          <label>
            Reassessment basis
            <input
              maxLength={500}
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm available crews are at the exercise start nodes.
          </label>
          <button
            disabled={
              busy ||
              !confirmed ||
              !basis.trim() ||
              !(Number(remaining) >= 1 && Number(remaining) <= 500)
            }
            onClick={() =>
              void rpc("reassess_exercise", {
                expected: d.revision,
                remaining_people: Number(remaining),
                trajectory: access,
                rationale: basis,
                positions_confirmed: confirmed,
              })
            }
          >
            Save revised planning inputs
          </button>
        </details>
      )}

      <details>
        <summary>Evidence for these priorities</summary>
        <p>
          Against the strongest adaptive comparator, leximax reduced aggregate
          modeled unmet service by 1.45% on synthetic confirmation and 5.49% in
          the Robert road-network exercise. In a later 48-request synthetic
          corridor comparison, the strongest adaptive rule left 9.28 unmet
          people-hours in aggregate, compared with 9.41 under leximax and 11.22
          under v1. Lower is better. The 15% target remains unmet. Robert used
          mapped geography and assumed demand, capacity, travel times and
          closures. Eight one-input checks per script do not measure
          combinations of changes. Field effectiveness and practitioner handover
          time remain unmeasured.
        </p>
      </details>
      <p>
        Both objectives reject infeasible commands and prefer policies that meet
        the deadline coverage floor in every modeled world and compatible
        observation. If none meet it, they first maximize minimum deadline
        coverage. They then minimize the largest unmet people-hours.
      </p>
      <p>
        Water v1 breaks that loss tie with lower worst-case operating cost.
        Water leximax v2 first compares each remaining world’s worst compatible
        loss, largest first, then worst-case operating cost. Either can use
        stable command ordering to break an exact tie. Leximax can therefore pay
        for inspection to help one world even when the worst world cannot
        benefit. Neither objective assumes scenario probabilities.
      </p>
      {coordinator && (
        <label>
          Approval objective
          <select
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
          >
            <option value="water.v1">
              Protect worst-case service, then conserve cost (water.v1)
            </option>
            {d.mode === "exercise" && (
              <option value="water.leximax.v2">
                Protect worst-case service, then improve other outcomes
                (water.leximax.v2)
              </option>
            )}
          </select>
        </label>
      )}
      {coordinator && (
        <p>
          Request ranked policies after selecting an objective. Previously
          approved work stays committed.
        </p>
      )}
      <p>
        Limits per district: 2 crews, 6 response actions, 3 uncertain groups, 1
        inspection epoch, 12 hours, 8 routes per pair and 10,000 policies.
      </p>
      {!input ? (
        <>
          <p>
            {d.prepared
              ? "Planning inputs are stale for this revision."
              : "Validated planning inputs are unavailable."}
          </p>
          {coordinator && d.mode === "exercise" && !d.prepared && (
            <button
              disabled={busy}
              onClick={() =>
                void rpc("prepare_exercise", { expected: d.revision })
              }
            >
              Load bounded water exercise
            </button>
          )}
        </>
      ) : (
        <>
          <p>{input.assumptions.join(" ")}</p>
          <p>
            Uncertain edges:{" "}
            {input.access_groups.map((g) => g.join(", ")).join(" / ") || "none"}
          </p>
          <ul>
            {input.services.map((s) => (
              <li key={s.origin}>
                {s.origin} · {s.people} people · {s.throughput_ml_h} mL/hour
                capacity
              </li>
            ))}
          </ul>
          <label>
            Coverage target (basis points)
            <input
              type="number"
              min="0"
              max="10000"
              value={target || String(input.coverage_basis_points)}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <label>
            Deadline (seconds)
            <input
              type="number"
              min="1"
              max={input.horizon_s}
              value={deadline || String(input.deadline_s)}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          {input.crews.map((c) => (
            <label key={c.id}>
              <input
                type="checkbox"
                checked={!excluded.includes(c.id)}
                onChange={(e) =>
                  setExcluded(
                    e.target.checked
                      ? excluded.filter((id) => id !== c.id)
                      : [...excluded, c.id],
                  )
                }
              />
              {c.id} · available at {c.available_s} s
            </label>
          ))}
          {coordinator && (
            <button
              disabled={busy}
              onClick={() =>
                void rpc("compare_objective", {
                  objective,
                  expected: d.revision,
                  coverage_bp: Number(target || input.coverage_basis_points),
                  deadline: Number(deadline || input.deadline_s),
                  crew_ids: input.crews
                    .map((c) => c.id)
                    .filter((id) => !excluded.includes(id)),
                })
              }
            >
              Request ranked policies
            </button>
          )}
        </>
      )}
      {onDemand && coordinator && input && (
        <button
          disabled={busy}
          onClick={() => {
            setObjective("water.v1");
            void rpc("compare_objective", {
              objective: "water.v1",
              expected: d.revision,
              coverage_bp: input.coverage_basis_points,
              deadline: input.deadline_s,
              crew_ids: [input.crews[0].id],
            });
          }}
        >
          Warm up planner with one crew
        </button>
      )}
      {onDemand &&
        coordinator &&
        d.job &&
        ["queued", "leased"].includes(d.job.status) && (
          <button disabled={busy} onClick={() => void retryWake(d.job!.id)}>
            Retry planner wake
          </button>
        )}
      {localFallback && (
        <p>Local fallback selected. Queued solves require the Mac worker.</p>
      )}
      {d.job && (
        <p>
          Job {d.job.status} · attempt {d.job.attempts} · input revision{" "}
          {d.job.revision}
        </p>
      )}
      {run && (
        <>
          <p>
            {run.result.status} · {run.result.evaluated} policies evaluated ·
            input revision {run.revision}
            {run.revision !== d.revision || run.job_id !== d.job?.id
              ? " · stale for approval"
              : ""}
          </p>
          <p>
            Stored run objective ·{" "}
            {run.result.decision?.objective_version ?? "water.v1"}
          </p>
          {objective !==
            (run.result.decision?.objective_version ?? "water.v1") && (
            <p>Request a solve for the selected objective before approving.</p>
          )}
          <p>{run.result.reason}</p>
          {run.result.exercise_comparison && (
            <RegionalComparison result={run.result.exercise_comparison} />
          )}
          <p>
            Unmet people-hours measure how many people lack modeled water
            service and for how long. Read each outcome before committing crews.
          </p>
          {run.result.alternatives.length > 0 && (
            <details open>
              <summary>What does inspecting change?</summary>
              <p>
                These are feasible alternatives on the stored inputs. Inspection
                occupies the named crew until its result arrives. Compare
                remaining service and cost under the same world.
              </p>
              {run.result.alternatives
                .filter(
                  (p, i, all) =>
                    all.findIndex(
                      (other) =>
                        other.initial.some((c) => c.action === "inspect") ===
                        p.initial.some((c) => c.action === "inspect"),
                    ) === i,
                )
                .map((p) => {
                  const inspection = p.initial.find(
                    (c) => c.action === "inspect",
                  );
                  return (
                    <section key={p.policy_hash}>
                      <h4>
                        {inspection
                          ? "Send an observer"
                          : p.initial.length ||
                              p.branches.some(([, cmds]) => cmds.length > 0)
                            ? "Act without inspection"
                            : "Wait or continue existing work"}
                      </h4>
                      <p>
                        {inspection
                          ? inspection.crew +
                            " spends " +
                            (inspection.finish_s - inspection.start_s) +
                            " seconds travelling and observing; result at second " +
                            inspection.finish_s +
                            "."
                          : "No crew time spent inspecting."}{" "}
                        Initial commands: {commands(p.initial)}
                      </p>
                      {p.metrics.map(([world, outcome, m]) => (
                        <p key={world + outcome}>
                          {world} · {outcome}:{" "}
                          {commands(
                            p.branches.find(([o]) => o === outcome)?.[1] ?? [],
                          )}
                          . {quantity(m.loss_people_hours)} unmet people-hours;{" "}
                          {quantity(m.coverage, 100)}% deadline coverage; cost{" "}
                          {m.cost} exercise units.
                        </p>
                      ))}
                    </section>
                  );
                })}
            </details>
          )}
          {run.result.alternatives.map((p, i) => (
            <article key={p.policy_hash}>
              <h4>Policy {i + 1}</h4>
              <p>Initial commands: {commands(p.initial)}</p>
              <ul>
                {p.branches.map(([o, cs]) => (
                  <li key={o}>
                    {o} → {commands(cs)}
                  </li>
                ))}
              </ul>
              <ul>
                {p.metrics.map(([w, o, m]) => (
                  <li key={w + o}>
                    {w} / {o} · {m.loss_people_hours} unmet people-hours ·
                    coverage {m.coverage} · operating cost {m.cost} · shortfall{" "}
                    {m.coverage_shortfall ?? "unrecorded"} · residual by origin{" "}
                    {m.residual_by_origin
                      ?.map(([id, loss]) => id + " " + loss + " people-hours")
                      .join(", ") ?? "unrecorded"}
                  </li>
                ))}
              </ul>
              {coordinator && (
                <button
                  disabled={
                    busy ||
                    objective !==
                      (run.result.decision?.objective_version ?? "water.v1") ||
                    run.revision !== d.revision ||
                    run.job_id !== d.job?.id
                  }
                  onClick={() =>
                    void rpc("approve_objective", {
                      objective,
                      run: run.id,
                      policy: p.policy_hash,
                      expected: d.revision,
                    })
                  }
                >
                  Approve policy {i + 1}
                </button>
              )}
            </article>
          ))}
        </>
      )}
      <section aria-label="Resource commitments">
        <h3>Resource commitments</h3>
        <p>
          {
            new Set(
              d.assignments
                .filter((a) => !["completed", "cancelled"].includes(a.state))
                .map((a) => a.resource_id),
            ).size
          }{" "}
          crews committed. Reassess before planning again to check remaining
          crews and stock.
        </p>
        <p>
          Physical stock includes reserved water. Completion deducts actual
          consumption and releases the unused reservation.
        </p>
        {d.stock.map((l) => (
          <p key={l.lot}>
            Physical stock {l.physical_ml} mL · reserved {l.reserved_ml} mL ·
            available {l.physical_ml - l.reserved_ml} mL
          </p>
        ))}
      </section>
      {coordinator &&
        d.assignments.slice(0, 1).map(
          (a) =>
            !d.observations.some(
              (o) => o.run_id === a.run_id && o.policy_hash === a.policy_hash,
            ) &&
            a.commands.branches.some(([o]) => o !== "unconditional") && (
              <fieldset key={a.id}>
                <legend>Inspection outcome</legend>
                <label>
                  Observation evidence
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                {a.commands.branches.map(([outcome]) => (
                  <button
                    disabled={busy || !reason.trim()}
                    key={outcome}
                    onClick={() =>
                      void rpc("record_observation", {
                        run: a.run_id,
                        policy: a.policy_hash,
                        outcome,
                        note: reason,
                      })
                    }
                  >
                    Record {outcome}
                  </button>
                ))}
              </fieldset>
            ),
        )}
      <Recovery
        db={db}
        scope={scope}
        coordinator={coordinator}
        closureBlockers={[
          ...(d.assignments.some(
            (a) => !["completed", "cancelled"].includes(a.state),
          )
            ? ["finish or cancel assignments"]
            : []),
          ...(d.reports.some((r) => r.review === "pending")
            ? ["review pending reports"]
            : []),
          ...(["queued", "leased"].includes(d.job?.status ?? "")
            ? ["wait for planning"]
            : []),
          ...(d.stock.some((l) => l.reserved_ml > 0)
            ? ["reconcile reserved water"]
            : []),
        ]}
        revision={d.revision}
      />
      <Handover
        key={scope.incident}
        db={db}
        scope={scope}
        revision={d.revision}
      />
    </section>
  );
}
