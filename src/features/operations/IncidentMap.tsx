import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scope } from "./offline";
import region from "../../../regions/us-sector.json";
import locations from "../../../regions/robert-v1/locations.geojson?raw";
const roadNodes: Record<string, number[]> = region.pack.nodes;
const entrances: {
  features: {
    geometry: { coordinates: number[] };
    properties: { role: string };
  }[];
} = JSON.parse(locations);
type Report = {
  id: string;
  description: string;
  observed_at: string | null;
  received_at: string;
};
type Context = {
  report_id: string;
  place: string | null;
  latitude: number | null;
  longitude: number | null;
  reference: string | null;
  conflicts_with: string | null;
};
export default function IncidentMap({
  db,
  scope,
  regional,
  revision,
}: {
  db: SupabaseClient;
  scope: Scope;
  regional: boolean;
  revision: number;
}) {
  const q = useQuery({
    queryKey: [
      "observation-locations",
      scope.user,
      scope.org,
      scope.incident,
      revision,
    ],
    queryFn: async () => {
      const [r, c] = await Promise.all([
        db
          .from("field_reports")
          .select("id,description,observed_at,received_at")
          .eq("organization_id", scope.org)
          .eq("incident_id", scope.incident)
          .order("received_at", { ascending: false }),
        db
          .from("observation_context")
          .select("report_id,place,latitude,longitude,reference,conflicts_with")
          .eq("organization_id", scope.org)
          .eq("incident_id", scope.incident),
      ]);
      if (r.error || c.error) throw Error("Observation locations unavailable");
      return {
        reports: r.data as Report[],
        contexts: new Map((c.data as Context[]).map((v) => [v.report_id, v])),
      };
    },
  });
  const points = (q.data?.reports ?? []).flatMap((r) => {
    const c = q.data?.contexts.get(r.id);
    return c && c.latitude !== null && c.longitude !== null
      ? [{ xy: [c.longitude, c.latitude], label: c.place || r.description }]
      : [];
  });
  const coords = [
    ...(regional ? Object.values(roadNodes) : []),
    ...points.map((p) => p.xy),
  ];
  const xs = coords.map((p) => p[0]),
    ys = coords.map((p) => p[1]);
  const x = (v: number) =>
    12 +
    (476 * (v - Math.min(...xs))) /
      Math.max(0.00001, Math.max(...xs) - Math.min(...xs));
  const y = (v: number) =>
    188 -
    (176 * (v - Math.min(...ys))) /
      Math.max(0.00001, Math.max(...ys) - Math.min(...ys));
  return (
    <section>
      <h3>Observation locations</h3>
      {coords.length > 0 ? (
        <svg
          viewBox="0 0 500 200"
          role="img"
          aria-label="Incident location overview. Each reported location is also listed below."
          style={{ maxWidth: 650, width: "100%", background: "#eff4f7" }}
        >
          {regional &&
            region.pack.edges.map((e) => (
              <line
                key={e.id}
                x1={x(roadNodes[e.start][0])}
                x2={x(roadNodes[e.end][0])}
                y1={y(roadNodes[e.start][1])}
                y2={y(roadNodes[e.end][1])}
                stroke="#456"
                strokeWidth={2}
              />
            ))}
          {regional &&
            entrances.features.map((f) => (
              <rect
                key={f.properties.role}
                x={x(f.geometry.coordinates[0]) - 4}
                y={y(f.geometry.coordinates[1]) - 4}
                width={8}
                height={8}
                fill="#294f95"
              >
                <title>{f.properties.role}</title>
              </rect>
            ))}
          {points.map((p, i) => (
            <circle
              key={i}
              cx={x(p.xy[0])}
              cy={y(p.xy[1])}
              r={5}
              fill="#a63606"
            >
              <title>{p.label}</title>
            </circle>
          ))}
        </svg>
      ) : (
        <p>No mapped locations available for this incident.</p>
      )}
      {regional && (
        <p>
          Lines show mapped roads. Squares show exercise locations for{" "}
          {entrances.features.map((f) => f.properties.role).join(", ")}. ©
          OpenStreetMap contributors, ODbL, retrieved 2026-11-29. The diagram
          does not establish road access.
        </p>
      )}
      <p role="status">
        {q.error?.message ??
          (q.isPending ? "Loading observation locations…" : "")}
      </p>
      {q.data?.reports.map((r) => {
        const c = q.data.contexts.get(r.id);
        return (
          <details key={r.id}>
            <summary>
              {c?.place || "Location unknown"} · {r.description}
            </summary>
            <p>
              Field report {r.id} · observed {r.observed_at ?? "unknown"} ·
              received {r.received_at}
            </p>
            <p>
              Coordinates:{" "}
              {c?.latitude != null
                ? c.latitude + ", " + c.longitude
                : "unknown"}
              . Supporting reference: {c?.reference || "none supplied"}.
            </p>
            {c?.conflicts_with && (
              <a href={"#evidence-" + c.conflicts_with}>
                Conflicts with report {c.conflicts_with}
              </a>
            )}
          </details>
        );
      })}
    </section>
  );
}
