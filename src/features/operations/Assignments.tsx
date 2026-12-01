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
};
type Assignment = {
  decision?: import("./Compare").Decision;
  id: string;
  revision: number;
  state: string;
  assignee: string | null;
  commands: {
    crew: string;
    initial: Command[];
    branches: [string, Command[]][];
    planning_clock: string;
  };
};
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
  const [fieldUser, setFieldUser] = useState("");
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("0");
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
      const { data, error } = await db
        .from("assignments")
        .select("id,revision,state,assignee,commands,decision")
        .eq("organization_id", scope.org)
        .eq("incident_id", scope.incident)
        .order("id");
      if (!active) return;
      if (error) {
        setMessage(error.message);
        return;
      }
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
    setSaving(true);
    try {
      await enqueue(scope, "update_assignment", {
        assignment: a.id,
        expected: a.revision,
        target,
        note: note.trim() || null,
        consumed_ml: ["completed", "cancelled"].includes(target)
          ? Number(amount)
          : 0,
      });
      onQueued();
    } finally {
      setSaving(false);
    }
  }
  return (
    <section>
      <h3>Assignments</h3>
      <button onClick={() => setRefresh((n) => n + 1)}>
        Refresh assignments
      </button>
      <p>{message}</p>
      {items.map((a) => (
        <article key={a.id}>
          <strong>
            {a.commands.crew} · {a.state}
          </strong>
          {a.decision && (
            <details>
              <summary>
                {a.decision.objective_version} · {a.decision.data_mode} · input
                revision {a.decision.input_revision}
              </summary>
              <p>
                Run {a.decision.run_id} · policy {a.decision.policy_hash}
              </p>
              <p>
                Engine {a.decision.engine_revision} · snapshot{" "}
                {a.decision.input_hash}
              </p>
            </details>
          )}
          <p>Planning clock {a.commands.planning_clock}</p>
          {a.commands.initial
            .filter((c) => c.crew === a.commands.crew)
            .map((c) => (
              <p key={c.action}>
                {c.action} · {c.start_s}–{c.finish_s} s
              </p>
            ))}
          {a.commands.branches.map(([o, cs]) => (
            <p key={o}>
              {o} ·{" "}
              {cs
                .filter((c) => c.crew === a.commands.crew)
                .map((c) => c.action)
                .join(", ") || "Wait or continue current work"}
            </p>
          ))}
          {(coordinator || a.assignee === scope.user) && (
            <>
              {coordinator && a.state === "reserved" && (
                <>
                  <label>
                    Field account ID
                    <input
                      value={fieldUser}
                      onChange={(e) => setFieldUser(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={saving || !fieldUser.trim()}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        const { error } = await db.rpc("set_assignment_owner", {
                          org: scope.org,
                          incident: scope.incident,
                          assignment: a.id,
                          expected: a.revision,
                          field_user: fieldUser,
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
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <label>
                    Actual water consumed (mL)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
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
                        !note.trim() ||
                        !Number.isSafeInteger(Number(amount)) ||
                        Number(amount) < 0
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
