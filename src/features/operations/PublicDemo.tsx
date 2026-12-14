import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { BridgeMark, CorridorPlate, PackFit } from "./Atlas";
import type { State } from "./Compare";
import scenario from "../../../public/exercises/melamchi-corridor.json";
import {
  enqueue,
  entries,
  synchronizeOutbox,
  type Entry,
  type Scope,
} from "./offline";
import { Readiness, Satellite } from "./FloodContext";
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
    [scope, setScope] = useState<Scope | null>(null),
    [queue, setQueue] = useState<Entry[]>([]),
    [asset, setAsset] = useState("approach"),
    [evidence, setEvidence] = useState(""),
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
      await refresh().catch(() => undefined);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function start(reset = false) {
    await action(async () => {
      const opened = await rpc(reset ? "reset" : "start");
      sessionStorage.setItem(tokenKey, token);
      const next = {
        user: "public-sandbox",
        org: opened.org,
        incident: opened.incident,
      };
      setScope(next);
      setQueue(await entries(next));
      setRole(opened.role ?? "coordinator");
      setEvidence("");
      setRecord(null);
    });
  }
  const initialized = useRef("");
  useEffect(() => {
    if (initialized.current !== token) {
      initialized.current = token;
      void start();
    }
  }, [token]);
  async function syncReports(active: Scope) {
    await synchronizeOutbox(active, true, (item) =>
      db.rpc("public_demo", {
        token,
        command: item.command,
        args: item.payload,
      }),
    );
    setQueue(await entries(active));
  }
  useEffect(() => {
    if (!scope) return;
    const reconnect = () => {
      void syncReports(scope)
        .then(refresh)
        .catch((e) => setMessage(String(e)));
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [scope, token]);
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
  const closed = Boolean(recovery?.after_action);
  const run = state?.run,
    assignments = state?.assignments ?? [];
  const closureBlocked =
    assignments.some((a) => !["completed", "cancelled"].includes(a.state)) ||
    Boolean(state?.reports.some((r) => r.review === "pending")) ||
    Boolean(
      recovery?.tasks?.some((t: { status: string }) => t.status !== "resolved"),
    );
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
        <span className="atlas-label">Public sandbox · Melamchi, Nepal</span>
        <h1>Flood operations</h1>
        {!state ? (
          <section>
            <CorridorPlate setup={scenario} />
            <p role="status">{message || "Restoring your workspace…"}</p>
            {!busy && (
              <button onClick={() => void start()}>Reconnect workspace</button>
            )}
          </section>
        ) : (
          <>
            <div className="revision-strip">
              <label>
                Workspace view
                <select
                  disabled={busy}
                  value={role}
                  onChange={(e) => {
                    const next = e.target.value;
                    void action(async () => {
                      await rpc("role", { role: next });
                      setRole(next);
                    });
                  }}
                >
                  <option value="coordinator">Commander</option>
                  <option value="field">Field operator</option>
                </select>
              </label>
              <span>Revision {state.revision} · exercise</span>
              <button disabled={busy} onClick={() => void action(refresh)}>
                Refresh exercise
              </button>
              <details>
                <summary>Workspace settings</summary>
                <button disabled={busy} onClick={() => void start(true)}>
                  Restart exercise
                </button>
              </details>
            </div>
            <nav className="lifecycle-nav" aria-label="Workspace sections">
              {[
                ["overview", "Overview"],
                ["readiness", "Forecasts and readiness"],
                ["demo-0", "Observations"],
                ["demo-1", "Plans"],
                ["demo-2", "Assignments"],
                ["resources", "Resources"],
                ["demo-3", "Recovery"],
                ["incident-record", "Incident record"],
              ].map(([id, label]) => (
                <a key={id} href={"#" + id}>
                  {label}
                </a>
              ))}
            </nav>
            <section>
              <h2 id="overview">Incident overview</h2>
              <label>
                Region and incident
                <select aria-label="Region and incident">
                  <option>Melamchi · 2021 flood tabletop</option>
                </select>
              </label>
              <CorridorPlate setup={scenario} />
              <p>
                {state.reports.filter((r) => r.review === "pending").length}{" "}
                observations awaiting review ·{" "}
                {
                  assignments.filter(
                    (a) => !["completed", "cancelled"].includes(a.state),
                  ).length
                }{" "}
                active commitments ·{" "}
                {recovery?.tasks?.filter(
                  (t: { status: string }) => t.status !== "resolved",
                ).length ?? 0}{" "}
                open recovery tasks
              </p>
              <p>
                Readiness scenario issued at exercise T+0 · historical
                Sentinel-2 observation 24 June 2021, 05:10 UTC.
              </p>
            </section>
            <Readiness
              stock={state.stock.reduce(
                (n, s) => n + s.physical_ml - s.reserved_ml,
                0,
              )}
              committed={assignments.some(
                (a) =>
                  a.commands.crew === "carrier" &&
                  !["completed", "cancelled"].includes(a.state),
              )}
            />
            <fieldset disabled={busy}>
              <h2 id="demo-0">Observations and exposure</h2>
              <Satellite selected={asset} setSelected={setAsset} />
              {role === "coordinator" && !recovery?.after_action && (
                <button
                  onClick={() =>
                    void action(async () => {
                      await rpc("recovery_command", {
                        expected: state.revision,
                        operation: "assess",
                        assessment: `Asset ${asset} · Verify condition in the field · UNOSAT Sentinel-2 2021-06-24 05:10 UTC`,
                        priority: "routine",
                      });
                    })
                  }
                >
                  Request verification of selected road
                </button>
              )}
              <p>
                The roads are sourced from OpenStreetMap. The closure and
                reports are an exercise. Confirming a report records a judgment;
                it does not prove the road safe.
              </p>
              {state.reports.map((r) => (
                <article key={r.id}>
                  <b>{r.description}</b>
                  <p>
                    {new Date(r.received).toLocaleString()} ·{" "}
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
              {role === "coordinator" &&
                !assignments.length &&
                state.reports.some((r) => r.review === "accepted") && (
                  <div>
                    <label>
                      Accepted evidence for planning
                      <select
                        value={evidence}
                        onChange={(e) => setEvidence(e.target.value)}
                      >
                        <option value="">Select reviewed evidence</option>
                        {state.reports
                          .filter((r) => r.review === "accepted")
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.description}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      disabled={!evidence}
                      onClick={() =>
                        void action(async () => {
                          await rpc("set_crossing", {
                            expected: state.revision,
                            condition: "clear",
                            evidence,
                          });
                        })
                      }
                    >
                      Model crossing as clear
                    </button>
                    <button
                      disabled={!evidence}
                      onClick={() =>
                        void action(async () => {
                          await rpc("set_crossing", {
                            expected: state.revision,
                            condition: "uncertain",
                            evidence,
                          });
                        })
                      }
                    >
                      Model crossing as uncertain
                    </button>
                  </div>
                )}
              <h2 id="demo-1">Compare response policies</h2>
              <CorridorPlate setup={scenario} />
              <PackFit setup={scenario} />
              <p>
                An uncertain crossing can rule out immediate delivery. Compare
                the feasible choices on the selected revision. Changing the
                assumed crossing supersedes prior rankings.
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
                    {run.result.alternatives.slice(0, 4).map((p, i) => {
                      const immediate = [
                        ...p.initial,
                        ...(p.branches.find(
                          ([label]) => label === "unconditional",
                        )?.[1] ?? []),
                      ];
                      return (
                        <section key={p.policy_hash} className="policy-option">
                          <span className="atlas-label">
                            Rank {i + 1} under selected priorities
                          </span>
                          <h3>
                            {p.initial.some((c) => c.action === "inspect")
                              ? "Inspect first"
                              : immediate.length
                                ? "Act immediately"
                                : "Wait or continue"}
                          </h3>
                          <p>
                            {immediate
                              .map(
                                (c) =>
                                  c.crew +
                                  " · " +
                                  c.action +
                                  " · " +
                                  (c.finish_s - c.start_s) +
                                  " s · " +
                                  c.load_ml +
                                  " mL",
                              )
                              .join(", ") || "No immediate departure"}
                          </p>
                          {p.branches
                            .filter(([label]) => label !== "unconditional")
                            .map(([label, commands]) => (
                              <p key={label}>
                                {label} ·{" "}
                                {commands
                                  .map(
                                    (c) =>
                                      c.crew +
                                      " " +
                                      c.action +
                                      " · " +
                                      c.load_ml +
                                      " mL",
                                  )
                                  .join(", ") || "Hold position"}
                              </p>
                            ))}
                          <ul>
                            {p.metrics.map(([world, outcome, m]) => (
                              <li key={world + outcome}>
                                {world} / {outcome} ·{" "}
                                {decimal(m.loss_people_hours)} unmet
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
                      );
                    })}
                  </div>
                </>
              )}
              <h2 id="demo-2">Assignments</h2>
              {role === "coordinator" &&
                assignments.some((a) =>
                  a.commands.branches.some(([o]) => o !== "unconditional"),
                ) &&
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
              {scope && (
                <section>
                  <h3>Field observation outbox</h3>
                  <button
                    disabled={!note.trim()}
                    onClick={async () => {
                      await enqueue(scope, "submit_observation", {
                        description: note,
                        observed_at: new Date().toISOString(),
                        place: asset,
                        latitude: null,
                        longitude: null,
                        reference: "Melamchi exercise / " + asset,
                        conflicts_with: null,
                      });
                      setQueue(await entries(scope));
                    }}
                  >
                    Save observation locally
                  </button>
                  <button onClick={() => void action(() => syncReports(scope))}>
                    Synchronize reports
                  </button>
                  {queue.map((item) => (
                    <p key={item.key}>
                      {String(item.payload.description)} · {item.state} ·{" "}
                      {item.detail}
                    </p>
                  ))}
                </section>
              )}
              <h2 id="resources">Resource ledger</h2>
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
                    <div>
                      <dt>Consumed</dt>
                      <dd>{scenario.stock_ml - s.physical_ml} mL</dd>
                    </div>
                  </dl>
                </div>
              ))}
              <h2 id="demo-3">Recovery</h2>
              {closureBlocked && (
                <p className="attention">
                  Closure pending. Complete assignments, review pending evidence
                  and resolve outstanding recovery tasks.
                </p>
              )}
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
                        assessment: `Asset ${asset} · Field verification and restoration · UNOSAT Sentinel-2 2021-06-24 05:10 UTC`,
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
                    {t.assessment} · {t.status} · opened{" "}
                    {new Date(t.created_at).toLocaleString()}
                  </p>
                  {t.outcome && <p>Recorded outcome · {t.outcome}</p>}
                  {t.status !== "resolved" && !closed && (
                    <button
                      onClick={() =>
                        void action(async () => {
                          await rpc("recovery_command", {
                            expected: state.revision,
                            operation:
                              t.status === "open" ? "start" : "resolve",
                            task: t.id,
                            outcome: note,
                          });
                        })
                      }
                    >
                      {t.status === "open"
                        ? "Start follow-up"
                        : "Verify restoration"}
                    </button>
                  )}
                </article>
              ))}
              {role === "coordinator" && !closed && (
                <button
                  disabled={closureBlocked}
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
              <h2 id="incident-record">Incident record</h2>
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
