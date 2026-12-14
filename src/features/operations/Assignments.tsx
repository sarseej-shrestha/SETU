import { usePersonnel } from "./personnel";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cacheSnapshot,
  enqueue,
  scopeKey,
  snapshot,
  type Scope,
} from "./offline";
type Command = {
  crew: string;
  action: string;
  start_s: number;
  finish_s: number;
  load_ml?: number;
  target_node?: string;
};
type Assignment = {
  decision?: import("./Compare").Decision;
  id: string;
  revision: number;
  state: string;
  assignee: string | null;
  observed?: string;
  commands: {
    crew: string;
    initial: Command[];
    branches: [string, Command[]][];
    planning_clock: string;
  };
};
function FieldOrder({ assignment: a }: { assignment: Assignment }) {
  const branch = a.observed ?? "unconditional";
  const visible = [
    ...a.commands.initial,
    ...(a.commands.branches.find(([label]) => label === branch)?.[1] ?? []),
  ].filter((c) => c.crew === a.commands.crew);
  const conditional = a.commands.branches.some(
    ([label]) => label !== "unconditional",
  );
  return (
    <div className="field-order">
      <span className="atlas-label">
        {a.observed
          ? "Recorded inspection · " + a.observed
          : conditional
            ? "Initial orders · outcome unavailable in this snapshot"
            : "Issued orders"}
      </span>
      {visible.length ? (
        visible.map((c) => (
          <p key={c.action + "-" + c.start_s}>
            <b>
              {c.action === "water"
                ? "Deliver water"
                : c.action === "inspect"
                  ? "Inspect access"
                  : c.action}
            </b>{" "}
            · node {c.target_node ?? "unrecorded"}
            <br />
            {c.load_ml === undefined
              ? "Load unrecorded"
              : c.load_ml === 0
                ? "No water load"
                : (c.load_ml / 1000).toLocaleString("en-US", {
                    maximumFractionDigits: 3,
                  }) + " L water load"}{" "}
            · seconds {c.start_s}–{c.finish_s}
          </p>
        ))
      ) : (
        <p>
          {conditional && !a.observed
            ? "No departure order for this crew ahead of the observation."
            : "Wait or continue existing work."}
        </p>
      )}
    </div>
  );
}
export default function Assignments({
  db,
  scope,
  coordinator,
  onQueued,
}: {
  db: SupabaseClient;
  scope: Scope;
  coordinator: boolean;
  onQueued: () => void;
}) {
  const [items, setItems] = useState<Assignment[]>([]);
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const roster = usePersonnel(db, scope, coordinator);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    const key = scopeKey(scope) + "assignments";
    async function get() {
      if (!navigator.onLine) {
        const saved = await snapshot<Assignment[]>(key);
        if (active) {
          setItems(saved?.data ?? []);
          setMessage(
            saved
              ? "Offline assignments as of " + saved.saved
              : "No downloaded assignments.",
          );
        }
        return;
      }
      // Read the assignment and its recorded branch at the same incident revision.
      const { data: state, error } = await db.rpc("get_operational_state", {
        org: scope.org,
        incident: scope.incident,
      });
      if (!active) return;
      if (error) {
        setMessage(error.message);
        return;
      }
      const observations: import("./Compare").State["observations"] =
        state.observations;
      const data = state.assignments.map(
        (a: Assignment & { run_id: string; policy_hash: string }) => ({
          id: a.id,
          revision: a.revision,
          state: a.state,
          assignee: a.assignee,
          commands: a.commands,
          decision: a.decision,
          observed: observations.find(
            (o) => o.run_id === a.run_id && o.policy_hash === a.policy_hash,
          )?.outcome,
        }),
      );
      await cacheSnapshot(key, data);
      if (active) {
        setItems(data);
        setMessage(data.length ? "" : "No assignments.");
      }
    }
    void get();
    const update = () => setRefresh((n) => n + 1);
    window.addEventListener("setu-assignments", update);
    window.addEventListener("setu-sync", update);
    return () => {
      active = false;
      window.removeEventListener("setu-assignments", update);
      window.removeEventListener("setu-sync", update);
    };
  }, [db, scope, refresh]);
  async function transition(a: Assignment, target: string) {
    setFocus(a.id);
    setSaving(true);
    try {
      await enqueue(scope, "update_assignment", {
        assignment: a.id,
        expected: a.revision,
        target,
        note: notes[a.id]?.trim() || null,
        consumed_ml: ["completed", "cancelled"].includes(target)
          ? Number(amounts[a.id] ?? 0)
          : 0,
      });
      onQueued();
    } finally {
      setSaving(false);
    }
  }
  const [focusId, setFocus] = useState("");
  const assigned = items.filter((a) => a.assignee === scope.user);
  const active = assigned.filter(
    (a) => !["completed", "cancelled"].includes(a.state),
  );
  const focus =
    items.find((a) => a.id === focusId) ?? active[0] ?? assigned[0] ?? items[0];
  return (
    <section>
      <h2>Assignments</h2>
      <p>
        {coordinator
          ? "Choose field personnel on the reserved assignment, then delegate. Refresh assignments to see the field operator’s acknowledgment."
          : "Refresh assignments after delegation. Acknowledge your assignment, then start it. Report a blocker if work stops. Record completion with actual water used."}
      </p>
      <button
        onClick={() => {
          setRefresh((n) => n + 1);
          if (coordinator) void roster.refetch();
        }}
      >
        Refresh assignments
      </button>
      <p role="status">{message}</p>
      {!coordinator && items.length > 1 && (
        <label>
          Assignment to inspect
          <select
            value={focus?.id ?? ""}
            onChange={(e) => setFocus(e.target.value)}
          >
            {items.map((a) => (
              <option key={a.id} value={a.id}>
                {a.commands.crew} · {a.state}
                {a.assignee === scope.user ? " · yours" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {(coordinator ? items : focus ? [focus] : []).map((a) => (
        <article className="assignment-sheet" key={a.id}>
          <span className="atlas-label">
            {a.assignee === scope.user ? "Assigned to you" : "Crew assignment"}
          </span>
          <strong>
            {a.commands.crew} · {a.state}
          </strong>
          <FieldOrder assignment={a} />
          {(a.assignee === scope.user || coordinator) &&
            ["reserved", "acknowledged", "underway"].includes(a.state) && (
              <p className="assignment-next">
                {a.state === "reserved"
                  ? coordinator
                    ? "Delegate or acknowledge this assignment."
                    : "Acknowledge to confirm receipt."
                  : a.state === "acknowledged"
                    ? "Start when the crew begins work."
                    : "Report progress or a blocker, then record actual water used."}
              </p>
            )}
          {a.decision && (
            <details>
              <summary>
                {a.decision.objective_version} · {a.decision.data_mode} · input
                revision {a.decision.input_revision}
              </summary>
              <p>
                Planning clock {a.commands.planning_clock} · Run{" "}
                {a.decision.run_id} · policy {a.decision.policy_hash}
              </p>
              <p>
                Engine {a.decision.engine_revision} · snapshot{" "}
                {a.decision.input_hash}
              </p>
            </details>
          )}

          <details>
            <summary>All planned branches</summary>
            {a.commands.initial
              .filter((c) => c.crew === a.commands.crew)
              .map((c) => (
                <p key={c.action}>
                  {c.action} → {c.target_node ?? "destination unrecorded"} ·{" "}
                  {c.load_ml ?? 0} mL · {c.start_s}–{c.finish_s} s
                </p>
              ))}
            {a.commands.branches.map(([o, cs]) => (
              <p key={o}>
                {o} ·{" "}
                {cs
                  .filter((c) => c.crew === a.commands.crew)
                  .map(
                    (c) =>
                      c.action +
                      " → " +
                      (c.target_node ?? "destination unrecorded") +
                      " · " +
                      (c.load_ml ?? 0) +
                      " mL",
                  )
                  .join(", ") || "Wait or continue current work"}
              </p>
            ))}
          </details>
          {(coordinator || a.assignee === scope.user) && (
            <>
              {coordinator && a.state === "reserved" && (
                <>
                  <label>
                    Field personnel
                    <select
                      value={owners[a.id] ?? ""}
                      onChange={(e) =>
                        setOwners({ ...owners, [a.id]: e.target.value })
                      }
                    >
                      <option value="">
                        {roster.error
                          ? roster.error.message
                          : roster.data?.length
                            ? "Choose field personnel"
                            : "No field personnel available"}
                      </option>
                      {roster.data?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={saving || !owners[a.id]}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        const { error } = await db.rpc("set_assignment_owner", {
                          org: scope.org,
                          incident: scope.incident,
                          assignment: a.id,
                          expected: a.revision,
                          field_user: owners[a.id],
                          request: crypto.randomUUID(),
                        });
                        setMessage(error?.message ?? "Assignment delegated");
                        setRefresh((n) => n + 1);
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    Delegate assignment
                  </button>
                </>
              )}
              {a.state === "reserved" && (
                <button
                  disabled={saving}
                  onClick={() => void transition(a, "acknowledged")}
                >
                  Acknowledge assignment
                </button>
              )}
              {a.state === "acknowledged" && (
                <button
                  disabled={saving}
                  onClick={() => void transition(a, "underway")}
                >
                  Start assignment
                </button>
              )}
              {["reserved", "acknowledged", "underway"].includes(a.state) && (
                <>
                  <label>
                    Outcome evidence
                    <textarea
                      value={notes[a.id] ?? ""}
                      onChange={(e) =>
                        setNotes({ ...notes, [a.id]: e.target.value })
                      }
                    />
                  </label>
                  {["acknowledged", "underway"].includes(a.state) &&
                    (["progress", "blocked"] as const).map((kind) => (
                      <button
                        key={kind}
                        disabled={saving || !notes[a.id]?.trim()}
                        onClick={async () => {
                          setSaving(true);
                          try {
                            await enqueue(scope, "report_assignment_progress", {
                              assignment: a.id,
                              kind,
                              note: notes[a.id],
                            });
                            setNotes((current) => ({
                              ...current,
                              [a.id]: "",
                            }));
                            onQueued();
                          } finally {
                            setSaving(false);
                          }
                        }}
                      >
                        {kind === "blocked"
                          ? "Report blocker"
                          : "Report progress"}
                      </button>
                    ))}
                  <label>
                    Actual water consumed (mL)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={amounts[a.id] ?? "0"}
                      onChange={(e) =>
                        setAmounts({ ...amounts, [a.id]: e.target.value })
                      }
                    />
                  </label>
                  {[
                    "cancelled",
                    ...(a.state === "underway" ? ["completed"] : []),
                  ].map((t) => (
                    <button
                      key={t}
                      disabled={
                        saving ||
                        !notes[a.id]?.trim() ||
                        !Number.isSafeInteger(Number(amounts[a.id] ?? 0)) ||
                        Number(amounts[a.id] ?? 0) < 0
                      }
                      onClick={() => void transition(a, t)}
                    >
                      {t === "completed"
                        ? "Record completion"
                        : "Cancel assignment"}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </article>
      ))}
    </section>
  );
}
