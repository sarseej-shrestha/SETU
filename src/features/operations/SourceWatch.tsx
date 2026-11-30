import land from "./assets/world-land.json";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Health = {
  feed: string;
  last_success: string | null;
  failure: string | null;
};
type Item = {
  feed: string;
  item_key: string;
  revision: string;
  mode: string;
  received_at: string;
  title: string;
  issued_time: string | null;
  units: string | null;
  geometry?: { type: string; coordinates: number[] } | null;
};
export default function SourceWatch({
  db,
  org,
  coordinator = false,
}: {
  db: SupabaseClient;
  org: string;
  coordinator?: boolean;
}) {
  const [health, setHealth] = useState<Health[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("Loading source state…");
  const [regions, setRegions] = useState<
    {
      district: string;
      capabilities: {
        validated_times: boolean;
        water_capacity: boolean;
        demand: boolean;
      };
    }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    void Promise.all([
      db
        .from("source_health")
        .select("feed,last_success,failure")
        .eq("organization_id", org)
        .order("feed"),
      db
        .from("source_items")
        .select(
          "feed,item_key,revision,mode,received_at,title:detail->>title,issued_time:detail->>issued_time,units:detail->>units,geometry:detail->geometry",
        )
        .eq("organization_id", org)
        .order("received_at", { ascending: false })
        .limit(50),
      db
        .from("region_versions")
        .select(
          "district:manifest->>district,capabilities:manifest->capabilities",
        )
        .eq("organization_id", org),
    ]).then(([feeds, entries, packs]) => {
      if (!current) return;
      if (feeds.error || entries.error) {
        setMessage(feeds.error?.message ?? entries.error!.message);
        return;
      }
      setHealth(feeds.data);
      setItems(
        entries.data.map((row) => {
          const g = row.geometry;
          const point =
            g &&
            typeof g === "object" &&
            !Array.isArray(g) &&
            g.type === "Point" &&
            Array.isArray(g.coordinates) &&
            g.coordinates.length === 2 &&
            g.coordinates.every((v) => typeof v === "number")
              ? { type: "Point", coordinates: g.coordinates.map(Number) }
              : null;
          return { ...row, geometry: point };
        }),
      );
      setRegions(
        (packs.data ?? []).flatMap((p) => {
          const c = p.capabilities;
          return c && typeof c === "object" && !Array.isArray(c)
            ? [
                {
                  district: p.district,
                  capabilities: {
                    validated_times: c.validated_times === true,
                    water_capacity: c.water_capacity === true,
                    demand: c.demand === true,
                  },
                },
              ]
            : [];
        }),
      );
      setMessage(
        feeds.data.length
          ? ""
          : "No source has been collected for this organization.",
      );
    });
    return () => {
      current = false;
    };
  }, [db, org, refresh]);
  return (
    <section>
      <h2>Source watch</h2>
      <button onClick={() => setRefresh((n) => n + 1)}>
        Refresh source state
      </button>
      {message && <p role="status">{message}</p>}
      <ul>
        {health.map((h) => (
          <li key={h.feed}>
            {h.feed} ·{" "}
            {h.last_success
              ? "Last successful collection " +
                new Date(h.last_success).toLocaleString() +
                " (" +
                Math.max(
                  0,
                  Math.floor((Date.now() - Date.parse(h.last_success)) / 60000),
                ) +
                " minutes ago)"
              : "Awaiting first successful collection"}
            {h.failure && " · Collection failed (" + h.failure + ")"}
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <>
          <svg
            viewBox="0 0 360 180"
            role="img"
            aria-label="Global discovery locations"
            style={{ width: "100%", background: "#183733" }}
          >
            <path d={land} fill="#52716c" />
            {items
              .filter((i) => i.geometry?.type === "Point")
              .map((i) => (
                <circle
                  key={i.feed + i.revision}
                  cx={180 + i.geometry!.coordinates[0]}
                  cy={90 - i.geometry!.coordinates[1]}
                  r={2}
                  fill="#ffd17c"
                >
                  <title>{i.title}</title>
                </circle>
              ))}
          </svg>
          <small>
            Land outlines: Natural Earth. Discovery locations: GDACS.
          </small>
          <h3>Recent source revisions</h3>
          <ul>
            {items.map((i) => (
              <li key={[i.feed, i.item_key, i.revision].join("/")}>
                <strong>{i.title}</strong> · {i.mode} · {i.feed} · {i.item_key}
                {i.issued_time && " · issued " + i.issued_time}
                {i.units && " · " + i.units}
                {coordinator && i.feed.startsWith("GDACS/") && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const { error } = await db.rpc("open_discovery", {
                          org,
                          feed_name: i.feed,
                          item: i.item_key,
                          source_version: i.revision,
                          request: crypto.randomUUID(),
                        });
                        setMessage(
                          error?.message ??
                            "Incident created with linked source evidence.",
                        );
                        if (!error)
                          window.dispatchEvent(new Event("setu-incidents"));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Open incident from source
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Regional capabilities</h3>
      {regions.length === 0 ? (
        <p>No imported district pack.</p>
      ) : (
        regions.map((r) => (
          <p key={r.district}>
            {r.district} · road times{" "}
            {r.capabilities.validated_times ? "validated" : "unavailable"} ·
            water capacity{" "}
            {r.capabilities.water_capacity ? "available" : "unavailable"} ·
            demand {r.capabilities.demand ? "available" : "unavailable"}
          </p>
        ))
      )}
      {health.some((h) => h.feed.startsWith("NWPS/")) && (
        <p>
          Gauge data is shown separately. Road-impact mapping is unavailable for
          this station.
        </p>
      )}
    </section>
  );
}
