import { RoutePlate, type AtlasPoint } from "./Atlas";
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
  const points: AtlasPoint[] = regional
    ? Object.entries(roadNodes).map(([id, [lon, lat]]) => ({
        id,
        lon,
        lat,
        label: id,
        detail: "Mapped road node",
        geometryOnly: true,
      }))
    : [];
  if (regional)
    for (const f of entrances.features) {
      const [lon, lat] = f.geometry.coordinates;
      points.push({
        id: "site-" + f.properties.role,
        label: f.properties.role,
        lon,
        lat,
        detail:
          "Mapped exercise location. Current access and staffing require confirmation.",
      });
    }
  for (const r of q.data?.reports ?? []) {
    const c = q.data?.contexts.get(r.id);
    if (c?.latitude != null && c.longitude != null)
      points.push({
        id: r.id,
        label: c.place || "Field report",
        lat: c.latitude,
        lon: c.longitude,
        detail:
          r.description + " · observed " + (r.observed_at ?? "time unknown"),
      });
  }
  return (
    <section>
      <h3>Observation locations</h3>
      <RoutePlate
        points={points}
        legs={regional ? region.pack.edges.map((e) => [e.start, e.end]) : []}
        caption="Incident location overview"
      />
      {regional && (
        <p>
          Lines show mapped roads. Numbered points identify observations and
          exercise locations for{" "}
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
