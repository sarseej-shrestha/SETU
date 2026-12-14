import { useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { BridgeMark, CorridorPlate, PackFit } from "./Atlas";
import type { State } from "./Compare";
import scenario from "../../../public/exercises/melamchi-corridor.json";
import "./workspace.css";
function decimal(value: string) {
  const [a, b = "1"] = String(value).split("/");
  return (Number(a) / Number(b)).toFixed(2);
}
const db = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const tokenKey = "setu-public-demo-v1";
export default function PublicDemo() {
  const [token, setToken] = useState(
      () => sessionStorage.getItem(tokenKey) || crypto.randomUUID(),
    ),
    [state, setState] = useState<State | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [role, setRole] = useState("coordinator"),
    [recovery, setRecovery] = useState<any>(null),
    [record, setRecord] = useState<any>(null),
    [note, setNote] = useState("Water delivered at the exercise entrance"),
    [amount, setAmount] = useState("1500");
  async function rpc(command: string, args: Record<string, unknown> = {}) {
    const r = await db.rpc("public_demo", { token, command, args });
    if (r.error) throw Error(r.error.message);
    return r.data;
  }
  async function refresh() {
    setState(await rpc("get_operational_state"));
    setRecovery(await rpc("get_recovery"));
  }
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("Waiting for server confirmation…");
    try {
      await fn();
      await refresh();
      setMessage("Accepted by server.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function start(reset = false) {
    await action(async () => {
      await rpc(reset ? "reset" : "start");
      sessionStorage.setItem(tokenKey, token);
      setRole("coordinator");
      setRecord(null);
    });
  }
  async function solve() {
    await action(async () => {
      const r = await rpc("compare_objective", {
        expected: state!.revision,
        coverage_bp: 10000,
        deadline: 300,
        crew_ids: ["carrier", "scout"],
        objective: "water.leximax.v2",
      });
      await wake(r.job_id);
    });
  }
  async function wake(job: string) {
    setMessage(
      "Request saved. The free hosted planner may take a minute to wake. Waiting for a live solve…",
    );
    const ticket = await rpc("issue_demo_wake", { job });
    const r = await fetch(import.meta.env.VITE_DEMO_PLANNER_URL + "/solve", {
      method: "POST",
      body: ticket,
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok)
      throw Error(
        "Planner unavailable. Retry this saved job or watch the recorded walkthrough below.",
      );
    const result = await r.json();
    if (result.status !== "ranked")
      throw Error("Plan still pending. Refresh or retry the saved job.");
  }
  const run = state?.run,
    assignments = state?.assignments ?? [];
  return (
    <main className="operations-workspace">
      <header className="atlas-mast">
        <div className="mast-brand">
          <BridgeMark />
          <b>SETU</b>
          <span>Interactive exercise</span>
        </div>
        <a href="/operations">Private operations</a>
      </header>
      <div className="public-demo">
        <span className="atlas-label">
          Public demonstration · exercise assumptions
        </span>
        <h1>
          See the evidence.
          <br />
          Choose the response.
        </h1>
        <p>
          SETU helps emergency coordinators compare uncertain access, commit
          resources and follow a response through field delivery and recovery.
        </p>
        {!state ? (
          <>
            <p>
              This private two-hour sandbox uses mapped Melamchi road segments
              and assumed demand, travel, staffing and inspection reliability.
              Every visitor gets separate exercise records.
            </p>
            <button disabled={busy} onClick={() => void start()}>
              Start interactive demo
            </button>
          </>
        ) : (
          <>
            <div className="revision-strip">
              <b>{role === "coordinator" ? "Commander" : "Field operator"}</b>
              <span>Revision {state.revision} · exercise</span>
              <button disabled={busy} onClick={() => void action(refresh)}>
                Refresh exercise
              </button>
              <button disabled={busy} onClick={() => void start(true)}>
                Restart exercise
              </button>
            </div>
            <p className="next-action">
              <strong>Next action</strong>
              {state.reports.some((r) => r.review === "pending")
                ? "Review both disputed reports."
                : !run
                  ? "Request a live policy comparison."
                  : !assignments.length
                    ? "Review the outcomes and approve policy 1 to try conditional delivery."
                    : assignments.some(
                          (a) => !["completed", "cancelled"].includes(a.state),
                        )
                      ? role === "coordinator"
                        ? "Record the inspection outcome, then switch to the field role."
                        : "Acknowledge, start and complete each crew assignment. Enter actual carrier consumption."
                      : "Switch to commander, resolve the recovery follow-up and close the exercise."}
            </p>
            <nav aria-label="Demo steps">
              {["Evidence", "Decisions", "Execution", "Recovery"].map(
                (x, i) => (
                  <a key={x} href={"#demo-" + i}>
                    {x}
                  </a>
                ),
              )}
            </nav>
            <fieldset disabled={busy}>
              <h2 id="demo-0">1 · Review conflicting observations</h2>
              <p>
                The roads are sourced from OpenStreetMap. The closure and
                reports are an exercise. Confirming a report records a judgment;
                it does not prove the road safe.
              </p>
              {state.reports.map((r) => (
                <article key={r.id}>
                  <b>{r.description}</b>
                  <p>
                    {r.review === "pending"
                      ? "Awaiting commander review"
                      : "Commander reviewed · " + r.review}
                  </p>
                  {r.review === "pending" && role === "coordinator" && (
                    <>
                      <button
                        onClick={() =>
                          void action(async () => {
                            await rpc("review_evidence", {
                              evidence: r.id,
                              expected: state.revision,
                              decision: "accepted",
                              reason:
                                "Reviewed as an uncertain exercise observation",
                            });
                          })
                        }
                      >
                        Accept observation
                      </button>
                      <button
                        onClick={() =>
                          void action(async () => {
                            await rpc("review_evidence", {
                              evidence: r.id,
                              expected: state.revision,
                              decision: "rejected",
                              reason:
                                "Conflicting exercise observation; keep access uncertain",
                            });
                          })
                        }
                      >
                        Reject observation
                      </button>
                    </>
                  )}
                </article>
              ))}
              <h2 id="demo-1">2 · Compare response policies</h2>
              <CorridorPlate setup={scenario} />
              <PackFit setup={scenario} />
              <p>
                The possible full-horizon closure makes immediate delivery
                infeasible across both modeled states. Compare safe waiting with
                inspection and conditional delivery. A clear report releases the
                carrier; a blocked report keeps it at the depot.
              </p>
              <p>
                35 people at an illustrative 500 mL per person-hour. The 10 L
                pack exceeds the carrier’s 6 L limit; the 5 L pack fits.
                Inspecting consumes the scout’s travel and observation time.
              </p>
              <p>
                Priority in this exercise protects worst-case service, then
                improves the remaining scenario losses before cost. Technical
                objective: water.leximax.v2.
              </p>
              {role === "coordinator" && (
                <button onClick={() => void solve()}>
                  Compare live policies
                </button>
              )}
              {state.job && ["queued", "leased"].includes(state.job.status) && (
                <button
                  onClick={() => void action(async () => wake(state.job!.id))}
                >
                  Retry saved solve
                </button>
              )}
              {run && (
                <>
                  <p>
                    {run.result.status} · stored input revision {run.revision}
                    {run.revision !== state.revision
                      ? " · superseded for approval"
                      : ""}
                  </p>
                  <div className="policy-grid">
                    {run.result.alternatives.slice(0, 4).map((p, i) => (
                      <section key={p.policy_hash} className="policy-option">
                        <span className="atlas-label">
                          Rank {i + 1} under selected priorities
                        </span>
                        <h3>
                          {p.initial.some((c) => c.action === "inspect")
                            ? "Inspect first"
                            : p.initial.length
                              ? "Act immediately"
                              : "Wait or continue"}
                        </h3>
                        <p>
                          {p.initial
                            .map(
                              (c) =>
                                c.crew +
                                " · " +
                                c.action +
                                " · " +
                                c.finish_s +
                                " s",
                            )
                            .join(", ") || "No initial departure"}
                        </p>
                        <ul>
                          {p.metrics.map(([world, outcome, m]) => (
                            <li key={world + outcome}>
                              {world} / {outcome} · {m.loss_people_hours} unmet
                              people-hours · cost {m.cost}
                            </li>
                          ))}
                        </ul>
                        {role === "coordinator" && (
                          <button
                            disabled={
                              !!assignments.length ||
                              run.revision !== state.revision
                            }
                            onClick={() =>
                              void action(async () => {
                                await rpc("approve_objective", {
                                  run: run.id,
                                  policy: p.policy_hash,
                                  expected: state.revision,
                                  objective: "water.leximax.v2",
                                });
                              })
                            }
                          >
                            Approve policy {i + 1}
                          </button>
                        )}
                      </section>
                    ))}
                  </div>
                </>
              )}
              <h2 id="demo-2">3 · Execute and reconcile</h2>
              {role === "coordinator" &&
                assignments.length > 0 &&
                !state.observations.length && (
                  <button
                    onClick={() =>
                      void action(async () => {
                        const a = assignments[0];
                        await rpc("record_observation", {
                          run: a.run_id,
                          policy: a.policy_hash,
                          outcome: "clear",
                          note: "Exercise scout reports clear access",
                        });
                      })
                    }
                  >
                    Record exercise inspection: clear
                  </button>
                )}
              <button
                onClick={() =>
                  void action(async () => {
                    const next =
                      role === "coordinator" ? "field" : "coordinator";
                    await rpc("role", { role: next });
                    setRole(next);
                  })
                }
              >
                Switch to{" "}
                {role === "coordinator" ? "field operator" : "commander"}
              </button>
              {assignments.map((a) => (
                <article key={a.id}>
                  <h3>
                    {a.commands.crew} · {a.state}
                  </h3>
                  <p>
                    {a.commands.branches
                      .map(
                        ([o, cs]) =>
                          o +
                          ": " +
                          (cs
                            .filter((c) => c.crew === a.commands.crew)
                            .map((c) => c.action + " " + c.load_ml + " mL")
                            .join(", ") || "wait"),
                      )
                      .join(" / ")}
                  </p>
                  {role === "field" && a.state === "underway" && (
                    <button
                      onClick={() =>
                        void action(async () => {
                          await rpc("report_assignment_progress", {
                            assignment: a.id,
                            kind: "progress",
                            note,
                          });
                        })
                      }
                    >
                      Report progress
                    </button>
                  )}
                  {role === "field" && (
                    <>
                      {["reserved", "acknowledged", "underway"].includes(
                        a.state,
                      ) && (
                        <button
                          onClick={() =>
                            void action(async () => {
                              await rpc("update_assignment", {
                                assignment: a.id,
                                expected: (a as any).revision,
                                target:
                                  a.state === "reserved"
                                    ? "acknowledged"
                                    : a.state === "acknowledged"
                                      ? "underway"
                                      : "completed",
                                note,
                                consumed_ml:
                                  a.state === "underway" &&
                                  a.commands.crew === "carrier"
                                    ? Number(amount)
                                    : 0,
                              });
                            })
                          }
                        >
                          {a.state === "reserved"
                            ? "Acknowledge"
                            : a.state === "acknowledged"
                              ? "Start work"
                              : "Record completion"}
                        </button>
                      )}
                    </>
                  )}
                </article>
              ))}
              <label>
                Progress or outcome note
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <label>
                Actual carrier consumption (mL)
                <input
                  type="number"
                  min="0"
                  max="5000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              {state.stock.map((s) => (
                <div className="ledger" key={s.lot}>
                  <dl>
                    <div>
                      <dt>On hand</dt>
                      <dd>{s.physical_ml} mL</dd>
                    </div>
                    <div>
                      <dt>Reserved</dt>
                      <dd>{s.reserved_ml} mL</dd>
                    </div>
                    <div>
                      <dt>Available</dt>
                      <dd>{s.physical_ml - s.reserved_ml} mL</dd>
                    </div>
                  </dl>
                </div>
              ))}
              <h2 id="demo-3">4 · Recovery and record</h2>
              <p>
                Complete both crew assignments, then record and resolve a
                follow-up before closing. Closed records remain available for
                this session.
              </p>
              {role === "coordinator" && !recovery?.tasks?.length && (
                <button
                  onClick={() =>
                    void action(async () => {
                      await rpc("recovery_command", {
                        expected: state.revision,
                        operation: "assess",
                        assessment: "Verify the water entrance after delivery",
                        priority: "routine",
                      });
                    })
                  }
                >
                  Assign recovery follow-up
                </button>
              )}
              {recovery?.tasks?.map((t: any) => (
                <article key={t.id}>
                  <p>
                    {t.assessment} · {t.status}
                  </p>
                  {t.status !== "resolved" && (
                    <button
                      onClick={() =>
                        void action(async () => {
                          await rpc("recovery_command", {
                            expected: state.revision,
                            operation:
                              t.status === "open" ? "start" : "resolve",
                            task: t.id,
                            outcome: "Entrance verified in this exercise",
                          });
                        })
                      }
                    >
                      {t.status === "open"
                        ? "Start follow-up"
                        : "Resolve follow-up"}
                    </button>
                  )}
                </article>
              ))}
              {role === "coordinator" && (
                <button
                  onClick={() =>
                    void action(async () => {
                      await rpc("recovery_command", {
                        expected: state.revision,
                        operation: "close",
                        outcome:
                          "Exercise delivery and entrance follow-up complete",
                      });
                      setRecord((await rpc("get_recovery")).after_action);
                    })
                  }
                >
                  Close exercise
                </button>
              )}
              {(record || recovery?.after_action) && (
                <>
                  <p>
                    Exercise closed. Resource balances and decisions are frozen
                    in this record.
                  </p>
                  <a
                    download="SETU-after-action.json"
                    href={
                      "data:application/json;charset=utf-8," +
                      encodeURIComponent(
                        JSON.stringify(
                          record || recovery.after_action,
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    Download after-action summary
                  </a>
                </>
              )}
            </fieldset>
          </>
        )}
        <p role="status">{message}</p>
        {busy && <p>Processing · please keep this page open.</p>}
        <details>
          <summary>Recorded backup · December presentation release</summary>
          <p>
            This captioned recording shows an earlier verified exercise. It is a
            recorded fallback, not a new solve.
          </p>
          <video
            controls
            preload="metadata"
            src="/demo-backup.mp4"
            style={{ width: "100%" }}
          />
          <a href="/demo-backup.mp4">Open backup recording</a>
        </details>
        <p>
          Session expired?{" "}
          <button
            onClick={() => {
              const t = crypto.randomUUID();
              sessionStorage.removeItem(tokenKey);
              setToken(t);
              setState(null);
              setMessage("");
            }}
          >
            Create a new private session
          </button>
        </p>
      </div>
      <footer className="atlas-footer">
        Sarseej Shrestha and Raman · Southeastern Louisiana University ·
        Exercise use only · Demo edition 2
      </footer>
    </main>
  );
}
