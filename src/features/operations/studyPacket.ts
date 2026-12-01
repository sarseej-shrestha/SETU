import type { Decision, State } from "./Compare";
type SourceDocument = Pick<
  State,
  | "title"
  | "mode"
  | "revision"
  | "timezone"
  | "assignments"
  | "stock"
  | "observations"
  | "reports"
> & {
  decision: Decision | null;
  captured_at: string;
  assumptions: string[] | null;
  approved: NonNullable<State["run"]>["result"]["alternatives"][number] | null;
  evidence: {
    source: string;
    revision: string;
    hash: string;
    review: string;
  }[];
};
export async function downloadStudyPacket(doc: SourceDocument) {
  if (doc.mode !== "exercise" || !/^Robert handover [AB]$/.test(doc.title))
    throw Error("Select a matched exercise handover.");
  const accounts = new Map<string, string>();
  function operator(id: string | null) {
    if (!id) return null;
    if (!accounts.has(id)) accounts.set(id, "Operator " + (accounts.size + 1));
    return accounts.get(id);
  }
  const packet = {
    version: "robert.study.v1",
    variant: doc.title.slice(-1),
    captured_at: doc.captured_at,
    decision: doc.decision,
    revision: doc.revision,
    timezone: doc.timezone,
    mode: doc.mode,
    assignments: doc.assignments.map((a) => ({
      crew: a.commands.crew,
      decision: a.decision,
      operator: operator(a.assignee),
      state: a.state,
      outcome: a.outcome,
      initial: a.commands.initial,
      branches: a.commands.branches,
    })),
    stock: doc.stock.map((s, i) => ({
      lot: i + 1,
      physical_ml: s.physical_ml,
      reserved_ml: s.reserved_ml,
      available_ml: s.physical_ml - s.reserved_ml,
    })),
    observations: doc.observations.map((o) => ({
      outcome: o.outcome,
      source: o.source_note,
    })),
    reports: doc.reports.map((r) => ({
      received: r.received,
      description: r.description,
      review: r.review,
    })),
    evidence: doc.evidence.map((e) => ({
      source: e.source,
      revision: e.revision,
      hash: e.hash,
      review: e.review,
    })),
    policy: doc.approved,
    assumptions: doc.assumptions,
  };
  const bytes = JSON.stringify(packet, null, 2) + "\n";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(bytes),
  );
  const hash = Array.from(new Uint8Array(digest), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "robert-" + packet.variant + "-r" + packet.revision + "-" + hash + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
