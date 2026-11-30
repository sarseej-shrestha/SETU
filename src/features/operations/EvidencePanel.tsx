import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
import type { State } from "./Compare";
import { readOperationalRecord } from "../../lib/contracts/operational";

export default function EvidencePanel({
  db,
  scope,
  state,
  coordinator,
}: {
  db: SupabaseClient;
  scope: Scope;
  state: State;
  coordinator: boolean;
}) {
  const cache = useQueryClient();
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState("");
  const [region, setRegion] = useState("");
  const [edge, setEdge] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const data = useQuery({
    queryKey: [
      "incident-evidence",
      scope.user,
      scope.org,
      scope.incident,
      state.revision,
    ],
    queryFn: async () => {
      const [items, records, packs] = await Promise.all([
        db
          .from("source_items")
          .select("feed,item_key,revision,mode,title:detail->>title")
          .eq("organization_id", scope.org)
          .order("received_at", { ascending: false })
          .limit(100),
        db
          .from("evidence")
          .select("record")
          .eq("organization_id", scope.org)
          .eq("incident_id", scope.incident)
          .neq("source", "field"),
        db
          .from("region_versions")
          .select("id,district:manifest->>district")
          .eq("organization_id", scope.org),
      ]);
      if (items.error || records.error || packs.error)
        throw new Error((items.error || records.error || packs.error)!.message);
      const evidence = records.data.flatMap((row) => {
        const r = readOperationalRecord({ record: row.record });
        return "kind" in r && r.kind === "evidence" ? [r] : [];
      });
      return { items: items.data, evidence, packs: packs.data };
    },
  });
  async function command(name: string, args: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await db.rpc(name, {
        org: scope.org,
        incident: scope.incident,
        expected: state.revision,
        request: crypto.randomUUID(),
        ...args,
      });
      setMsg(r.error?.message ?? "Accepted by server");
      if (!r.error)
        await cache.invalidateQueries({
          queryKey: ["incident-state", scope.user, scope.org, scope.incident],
        });
    } finally {
      setBusy(false);
    }
  }
  if (!data.data) return <p>{data.error?.message}</p>;
  const { items, evidence, packs } = data.data,
    accepted = state.reports.filter((r) => r.review === "accepted");
  return (
    <>
      <h3>Provider evidence</h3>
      {evidence.length === 0 && (
        <p>No provider evidence attached to this revision.</p>
      )}
      <ul>
        {evidence.map((e) => (
          <li id={"evidence-" + e.id} key={e.id}>
            {e.source} · {e.provenance} · {e.review} · {e.flags.join(", ")} ·{" "}
            {e.issued.time ?? "Issuance unknown"}
            {coordinator && e.review === "pending" && (
              <>
                <label>
                  Provider review rationale
                  <input
                    value={reason}
                    onChange={(v) => setReason(v.target.value)}
                  />
                </label>
                {["accepted", "rejected"].map((decision) => (
                  <button
                    key={decision}
                    disabled={busy || !reason.trim()}
                    onClick={() =>
                      void command("review_evidence", {
                        evidence: e.id,
                        decision,
                        reason,
                      })
                    }
                  >
                    {decision === "accepted"
                      ? "Accept provider evidence"
                      : "Reject provider evidence"}
                  </button>
                ))}
              </>
            )}
          </li>
        ))}
      </ul>
      {coordinator && items.length > 0 && (
        <>
          <label>
            Source revision
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Choose revision</option>
              {items.map((r, i) => (
                <option key={r.feed + r.item_key + r.revision} value={i}>
                  {r.title} · {r.item_key} · {r.mode} ·{" "}
                  {r.revision.slice(0, 16)}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy || selected === ""}
            onClick={() => {
              const r = items[Number(selected)];
              void command("attach_source", {
                feed_name: r.feed,
                item: r.item_key,
                source_version: r.revision,
              });
            }}
          >
            Attach evidence
          </button>
        </>
      )}
      {coordinator && accepted.length > 0 && packs.length > 0 && (
        <details>
          <summary>Confirm a road restriction from field evidence</summary>
          <label>
            Accepted report
            <select value={report} onChange={(e) => setReport(e.target.value)}>
              <option value="">Choose report</option>
              {accepted.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.description}
                </option>
              ))}
            </select>
          </label>
          <label>
            District pack
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">Choose pack</option>
              {packs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.district}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mapped directed edge ID
            <input value={edge} onChange={(e) => setEdge(e.target.value)} />
          </label>
          <label>
            Effective start (UTC RFC3339)
            <input value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Effective end (UTC RFC3339)
            <input value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label>
            Restriction reason
            <input value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button
            disabled={
              busy ||
              !report ||
              !region ||
              !edge ||
              !reason.trim() ||
              !start.endsWith("Z") ||
              !end.endsWith("Z") ||
              !(Date.parse(end) > Date.parse(start))
            }
            onClick={() =>
              void command("confirm_restriction", {
                evidence_id: report,
                region,
                edge,
                starts: start,
                ends: end,
                reason,
              })
            }
          >
            Confirm effective restriction
          </button>
        </details>
      )}
      <p role="status">{msg}</p>
    </>
  );
}
