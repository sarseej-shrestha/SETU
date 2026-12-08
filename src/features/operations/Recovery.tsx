import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
import { usePersonnel } from "./personnel";
type Task = {
  id: string;
  assessment: string;
  priority: string;
  owner_id: string;
  status: string;
  outcome: string | null;
};
export default function Recovery({
  db,
  scope,
  coordinator,
  revision,
}: {
  db: SupabaseClient;
  scope: Scope;
  coordinator: boolean;
  revision: number;
}) {
  const roster = usePersonnel(db, scope, coordinator);
  const [assessment, setAssessment] = useState(""),
    [owner, setOwner] = useState(scope.user),
    [priority, setPriority] = useState("routine"),
    [notes, setNotes] = useState<Record<string, string>>({}),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  const q = useQuery({
    queryKey: ["recovery", scope.user, scope.org, scope.incident, revision],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [a, b] = await Promise.all([
        db
          .from("recovery_tasks")
          .select("*")
          .eq("organization_id", scope.org)
          .eq("incident_id", scope.incident)
          .order("created_at"),
        db
          .from("incidents")
          .select("revision,after_action")
          .eq("organization_id", scope.org)
          .eq("id", scope.incident)
          .single(),
      ]);
      if (a.error || b.error)
        throw Error(
          "Recovery state unavailable. Reconnect and refresh operational state.",
        );
      return { tasks: a.data as Task[], ...b.data };
    },
  });
  async function command(operation: string, args: Record<string, unknown>) {
    if (!q.data || pending) return;
    setPending(true);
    try {
      const { error } = await db.rpc("recovery_command", {
        org: scope.org,
        incident: scope.incident,
        expected: q.data.revision,
        request: crypto.randomUUID(),
        operation,
        ...args,
      });
      setMessage(
        error?.message === "outstanding_work"
          ? "Resolve needs, review evidence, finish pending solves and reconcile all assignments before closing."
          : (error?.message ?? "Recorded by server"),
      );
      if (!error && operation === "assess") setAssessment("");
      await q.refetch();
      window.dispatchEvent(new Event("setu-sync"));
      if (operation === "close" && !error)
        window.dispatchEvent(new Event("setu-incidents"));
    } finally {
      setPending(false);
    }
  }
  const closed = q.data?.after_action;
  return (
    <section id="recovery">
      <h3>Recovery and after-action review</h3>
      {!q.data && <p>{q.error?.message ?? "Loading recovery state…"}</p>}
      {q.data && (
        <>
          {closed ? (
            <>
              <p>
                Incident closed · revision {closed.revision}. {closed.summary}
              </p>
              <a
                download={"after-action-" + scope.incident + ".json"}
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify(closed, null, 2))
                }
              >
                Export after-action summary
              </a>
            </>
          ) : (
            <p>
              Record damage or unmet needs, assign follow-up and resolve
              outstanding work before closure.
            </p>
          )}
          {coordinator && !closed && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void command("assess", {
                  assessment,
                  owner_id: owner,
                  priority,
                });
              }}
            >
              <label>
                Damage or need assessment
                <textarea
                  required
                  maxLength={2000}
                  value={assessment}
                  onChange={(e) => setAssessment(e.target.value)}
                />
              </label>
              <label>
                Recovery owner
                <select
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                >
                  <option value={scope.user}>Me (commander)</option>
                  {roster.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Recovery priority
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option>routine</option>
                  <option>urgent</option>
                </select>
              </label>
              <button disabled={pending || !navigator.onLine}>
                Assign recovery task
              </button>
            </form>
          )}
          {!q.data.tasks.length && <p>No recovery assessments recorded.</p>}
          {q.data.tasks.map((t) => (
            <article key={t.id}>
              <strong>{t.assessment}</strong>
              <p>
                {t.priority} · {t.status} ·{" "}
                {t.owner_id === scope.user
                  ? "Assigned to you"
                  : (roster.data?.find((p) => p.id === t.owner_id)?.label ??
                    "Assigned to another team member")}
              </p>
              {t.outcome && <p>{t.outcome}</p>}
              {!closed &&
                (t.owner_id === scope.user || coordinator) &&
                (t.status === "open" ? (
                  <button
                    disabled={pending}
                    onClick={() => void command("start", { task: t.id })}
                  >
                    Start recovery task
                  </button>
                ) : t.status === "underway" ? (
                  <>
                    <label>
                      Recovery outcome
                      <textarea
                        disabled={pending || q.isPlaceholderData}
                        maxLength={2000}
                        value={notes[t.id] ?? ""}
                        onChange={(e) =>
                          setNotes({ ...notes, [t.id]: e.target.value })
                        }
                      />
                    </label>
                    <button
                      disabled={pending || !notes[t.id]?.trim()}
                      onClick={() =>
                        void command("resolve", {
                          task: t.id,
                          outcome: notes[t.id],
                        })
                      }
                    >
                      Resolve recovery task
                    </button>
                  </>
                ) : null)}
            </article>
          ))}
          {!closed && coordinator && (
            <details>
              <summary>Close incident</summary>
              <p>
                Closure freezes the after-action record and prevents further
                commands for this incident.
              </p>
              <label>
                Closure summary
                <textarea
                  maxLength={2000}
                  value={notes.close ?? ""}
                  onChange={(e) =>
                    setNotes({ ...notes, close: e.target.value })
                  }
                />
              </label>
              <button
                disabled={pending || !notes.close?.trim()}
                onClick={() => void command("close", { outcome: notes.close })}
              >
                Confirm incident closure
              </button>
            </details>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
