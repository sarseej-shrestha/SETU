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
};
export default function SourceWatch({
  db,
  org,
}: {
  db: SupabaseClient;
  org: string;
}) {
  const [health, setHealth] = useState<Health[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("Loading source state…");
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
          "feed,item_key,revision,mode,received_at,title:detail->>title,issued_time:detail->>issued_time,units:detail->>units",
        )
        .eq("organization_id", org)
        .order("received_at", { ascending: false })
        .limit(50),
    ]).then(([feeds, entries]) => {
      if (!current) return;
      if (feeds.error || entries.error) {
        setMessage(feeds.error?.message ?? entries.error!.message);
        return;
      }
      setHealth(feeds.data);
      setItems(entries.data);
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
                new Date(h.last_success).toLocaleString()
              : "Awaiting first successful collection"}
            {h.failure && " · Collection failed (" + h.failure + ")"}
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <>
          <h3>Recent source revisions</h3>
          <ul>
            {items.map((i) => (
              <li key={[i.feed, i.item_key, i.revision].join("/")}>
                <strong>{i.title}</strong> · {i.mode} · {i.feed} · {i.item_key}
                {i.issued_time && " · issued " + i.issued_time}
                {i.units && " · " + i.units}
              </li>
            ))}
          </ul>
        </>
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
