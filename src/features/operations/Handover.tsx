import { downloadStudyPacket } from "./studyPacket";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
import type { Decision, State } from "./Compare";
type Document = Pick<
  State,
  | "title"
  | "revision"
  | "mode"
  | "timezone"
  | "assignments"
  | "stock"
  | "observations"
  | "reports"
> & {
  decision: Decision | null;
  version: string;
  captured_at: string;
  assumptions: string[] | null;
  approved: NonNullable<State["run"]>["result"]["alternatives"][number] | null;
  evidence: {
    id: string;
    source: string;
    revision: string;
    hash: string;
    review: string;
  }[];
};
export default function Handover({
  db,
  scope,
  revision,
}: {
  db: SupabaseClient;
  scope: Scope;
  revision: number;
}) {
  const [doc, setDoc] = useState<Document | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section id="handover">
      <h2>Handover</h2>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await db.rpc("get_handover", {
              org: scope.org,
              incident: scope.incident,
              expected: revision,
            });
            if (r.error) {
              setError(r.error.message);
              return;
            }
            setDoc(r.data);
            setError("");
          } finally {
            setBusy(false);
          }
        }}
      >
        Capture handover revision {revision}
      </button>
      {error && <p role="alert">{error}</p>}
      {doc && (
        <>
          <a
            download={
              "exercise-resource-worksheet-" +
              scope.incident +
              "-r" +
              doc.revision +
              ".json"
            }
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(
                JSON.stringify(
                  {
                    format: "setu.resource-worksheet.v1",
                    purpose:
                      "Proposed manual resource-request worksheet for review. No transmission or agency acceptance.",
                    incident_id: scope.incident,
                    captured_revision: doc.revision,
                    mode: doc.mode,
                    local_completion_required: [
                      "Parish or municipal emergency declaration reference, if required",
                      "Requesting official; knowledgeable point of contact, telephone and email",
                      "Verified delivery location and contact",
                      "Required-by time",
                      "Quantity and unit requested from outside the organization",
                      "Authorization and official request identifier",
                    ],
                    reported_needs: doc.reports,
                    modeled_unmet_by_world: doc.approved?.metrics ?? null,
                    stock_ml: doc.stock,
                    assignments: doc.assignments,
                    evidence: doc.evidence,
                    source_handover: doc,
                  },
                  null,
                  2,
                ),
              )
            }
          >
            Download resource-request worksheet
          </a>
          <button onClick={() => window.print()}>
            Print captured handover
          </button>
          {doc.mode === "exercise" &&
            /^Robert handover [AB]$/.test(doc.title) && (
              <button
                onClick={() =>
                  void downloadStudyPacket(doc).catch((e) =>
                    setError(String(e)),
                  )
                }
              >
                Download matched exercise packet
              </button>
            )}
          <article className="print-handover">
            <h1>
              {doc.title} · handover revision {doc.revision}
            </h1>
            <p>
              {doc.mode} · {doc.version} · captured{" "}
              {new Date(doc.captured_at).toLocaleString("en", {
                timeZone: doc.timezone,
              })}{" "}
              {doc.timezone}
            </p>
            {doc.decision && (
              <section aria-label="Approved decision">
                <h2>Approved decision</h2>
                <p>
                  {doc.decision.objective_version} · {doc.decision.data_mode} ·
                  input revision {doc.decision.input_revision}
                </p>
                <p>
                  Run {doc.decision.run_id} · policy {doc.decision.policy_hash}
                </p>
                <p>
                  Engine {doc.decision.engine_revision} · snapshot{" "}
                  {doc.decision.input_hash}
                </p>
              </section>
            )}
            <h2>Assignments and outcomes</h2>
            {doc.assignments.length ? (
              doc.assignments.map((a) => (
                <p key={a.id}>
                  {a.commands.crew} · {a.state} · assigned to{" "}
                  {a.assignee ?? "unassigned"} ·{" "}
                  {a.outcome ?? "No outcome recorded"}{" "}
                  {a.decision &&
                    " · " + a.decision.objective_version + " · run " + a.run_id}
                </p>
              ))
            ) : (
              <p>No active or completed assignments.</p>
            )}
            <h2>Conditional work</h2>
            {doc.assignments
              .filter((a) =>
                a.commands.branches.some(([o]) => o !== "unconditional"),
              )
              .map((a) => {
                const observed = doc.observations.find(
                  (o) =>
                    o.run_id === a.run_id && o.policy_hash === a.policy_hash,
                );
                return (
                  <p key={a.id}>
                    {a.commands.crew} ·{" "}
                    {observed
                      ? "Observation: " + observed.outcome
                      : "Pending inspection"}{" "}
                    ·{" "}
                    {a.commands.branches
                      .filter(([o]) => !observed || o === observed.outcome)
                      .map(
                        ([o, cs]) =>
                          o +
                          ": " +
                          (cs
                            .filter((c) => c.crew === a.commands.crew)
                            .map((c) => c.action)
                            .join(", ") || "continue or wait"),
                      )
                      .join(" / ")}
                  </p>
                );
              })}
            <h2>Residual water demand</h2>
            {doc.approved?.metrics.map(([w, o, m]) => (
              <p key={w + o}>
                {w} / {o} · {m.loss_people_hours} modeled unmet people-hours ·{" "}
                {m.residual_by_origin
                  ?.map(([id, q]) => id + " " + q)
                  .join(", ")}
              </p>
            )) ?? <p>No approved modeled coverage.</p>}
            <h2>Stock</h2>
            {doc.stock.length ? (
              doc.stock.map((s) => (
                <p key={s.lot}>
                  {s.lot} · physical {s.physical_ml} mL · reserved{" "}
                  {s.reserved_ml} mL
                </p>
              ))
            ) : (
              <p>No stock recorded.</p>
            )}
            <h2>Assumptions</h2>
            <p>
              {doc.assumptions?.join(" ") ?? "No approved model assumptions."}
            </p>
            <h2>Evidence</h2>
            <ul>
              {doc.evidence.map((e) => (
                <li key={e.id}>
                  <a href={"?incident=" + scope.incident + "#evidence-" + e.id}>
                    {e.source} · {e.review}
                  </a>{" "}
                  · revision {e.revision} · SHA-256 {e.hash}
                  {doc.reports.find((r) => r.id === e.id)?.description &&
                    " · " + doc.reports.find((r) => r.id === e.id)?.description}
                </li>
              ))}
            </ul>
          </article>
        </>
      )}
    </section>
  );
}
