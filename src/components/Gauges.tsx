import { useEffect, useState } from "react";
const sites = {
  "07375500": "Tangipahoa at Robert",
  "07376500": "Natalbany at Baptist",
  "07375650": "Tangipahoa near Ponchatoula",
};
const waterApi = "https://api.waterdata.usgs.gov/ogcapi/v0/collections/";
const stationQuery = `f=json&monitoring_location_id=${Object.keys(sites)
  .map((id) => `USGS-${id}`)
  .join(",")}&parameter_code=00065`;
const alertUrl = "https://api.weather.gov/alerts/active?point=30.5044,-90.4612";
const pollingMs = 5 * 60_000;
const windowMs = 24 * 60 * 60_000;
const staleMs = 2 * 60 * 60_000;
type Reading = {
  site: string;
  code: string;
  value: number;
  time: string;
  unit: string;
  quality: string;
};
export function observations(data: {
  features: { properties: Record<string, string> }[];
}): Reading[] {
  const rows: Reading[] = [];
  for (const { properties: p } of data.features) {
    const site = p.monitoring_location_id?.replace(/^USGS-/, ""),
      code = p.parameter_code;
    const unit = code === "00060" ? "ft^3/s" : code === "00065" ? "ft" : null;
    if (
      (!Object.hasOwn(sites, site) && site !== "07375300") ||
      !unit ||
      unit !== p.unit_of_measure ||
      !String(p.value ?? "").trim() ||
      !Number.isFinite(+p.value) ||
      +p.value === -999999 ||
      !(Date.parse(p.time) <= Date.now())
    )
      continue;
    rows.push({
      site,
      code,
      value: +p.value,
      time: p.time,
      unit,
      quality: [p.approval_status, p.qualifier].filter(Boolean).join(" · "),
    });
  }
  return rows.sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}
export const centralTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
type Alert = { id: string; event: string; expires: string; sent: string };
type Snapshot<T> = { updated: number; data: T };

function readSnapshot<T>(key: string): Snapshot<T> | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    return saved && Number.isFinite(saved.updated) && Array.isArray(saved.data)
      ? saved
      : undefined;
  } catch {
    return undefined;
  }
}

function useFeed<T>(
  key: string,
  enabled: boolean,
  request: (signal: AbortSignal) => Promise<T>,
  revision: number,
) {
  const [snapshot, setSnapshot] = useState(() => readSnapshot<T>(key));
  const [status, setStatus] = useState<
    "connecting" | "connected" | "reconnecting"
  >("connecting");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let timer: number | undefined;
    let current: AbortController | undefined;
    async function refresh() {
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const data = await request(controller.signal);
        if (!active) return;
        const next = { updated: Date.now(), data };
        setSnapshot(next);
        setStatus("connected");
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* Cache is optional. */
        }
      } catch {
        if (active) setStatus("reconnecting");
      } finally {
        window.clearTimeout(timeout);
        if (active) timer = window.setTimeout(refresh, pollingMs);
      }
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
      current?.abort();
    };
  }, [key, enabled, request, revision]);
  return { snapshot, status };
}

async function fetchJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function fetchWater(signal: AbortSignal) {
  const start = new Date(Date.now() - windowMs).toISOString();
  const [latest, history] = await Promise.allSettled([
    fetchJson(
      `${waterApi}latest-continuous/items?${stationQuery}&limit=30`,
      signal,
    ),
    fetchJson(
      `${waterApi}continuous/items?${stationQuery}&datetime=${encodeURIComponent(start + "/..")}&limit=2000`,
      signal,
    ),
  ]);
  const rows = (response: typeof latest) =>
    response.status === "fulfilled" ? observations(response.value) : [];
  const points = [...rows(history), ...rows(latest)];
  if (!points.length) throw new Error("No valid USGS observations");
  return [
    ...new Map(
      points.map((p) => [`${p.site}/${p.code}/${p.time}`, p]),
    ).values(),
  ].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

async function fetchAlerts(signal: AbortSignal): Promise<Alert[]> {
  const { features } = await fetchJson(alertUrl, signal);
  if (!Array.isArray(features)) throw new Error("Invalid NWS response");
  return features.flatMap(
    ({
      id,
      properties,
    }: {
      id: string;
      properties?: Alert & { status?: string };
    }) =>
      properties?.status === "Actual" &&
      typeof properties.event === "string" &&
      Number.isFinite(Date.parse(properties.expires))
        ? [
            {
              id,
              event: properties.event,
              expires: properties.expires,
              sent: properties.sent,
            },
          ]
        : [],
  );
}

export function useWaterMonitoring(enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const water = useFeed("setu-console-water-v1", enabled, fetchWater, revision);
  return { ...water, revision, refresh: () => setRevision((n) => n + 1) };
}

const thresholds = [
  { label: "Action", ft: 13 },
  { label: "Minor", ft: 15 },
  { label: "Moderate", ft: 18 },
  { label: "Major", ft: 21 },
];

function StageThresholds({ value }: { value: number }) {
  const max = Math.max(24, Math.ceil(value / 4) * 4);
  return (
    <div className="stage-thresholds">
      <div className="stage-track" aria-hidden="true">
        {thresholds.map(({ label, ft }) => (
          <i key={label} style={{ left: `${(ft / max) * 100}%` }} />
        ))}
        <b style={{ left: `${(Math.max(0, value) / max) * 100}%` }} />
      </div>
      <div className="stage-labels mono">
        {thresholds.map(({ label, ft }) => (
          <span key={label}>
            {label} {ft} ft
          </span>
        ))}
      </div>
      <a
        className="mono"
        href="https://water.noaa.gov/gauges/ROBL1"
        target="_blank"
        rel="noreferrer"
      >
        NWS thresholds · ROBL1
      </a>
    </div>
  );
}

function Sparkline({ rows, now }: { rows: Reading[]; now: number }) {
  if (rows.length < 2)
    return <span className="mono meta">24h history unavailable</span>;
  const values = rows.map((r) => r.value);
  const min = Math.min(...values),
    max = Math.max(...values);
  const range = max - min;
  const points = rows
    .map(
      (r) =>
        `${180 * (1 - (now - Date.parse(r.time)) / windowMs)},${range ? 25 - (22 * (r.value - min)) / range : 14}`,
    )
    .join(" ");
  const delta = rows[0].value - rows[rows.length - 1].value;
  return (
    <div className="spark-row">
      <svg
        viewBox="0 0 180 28"
        role="img"
        aria-label={`24-hour stage, ${min} to ${max} feet`}
      >
        <path d="M0 5H180M0 14H180M0 23H180" />
        <polyline points={points} />
      </svg>
      <span className="mono meta">
        {delta > 0 ? "Rising" : delta < 0 ? "Falling" : "Steady"} · 24h
      </span>
    </div>
  );
}

export default function Gauges({
  monitoring,
  now,
}: {
  monitoring: ReturnType<typeof useWaterMonitoring>;
  now: number;
}) {
  const alerts = useFeed(
    "setu-console-nws-v1",
    true,
    fetchAlerts,
    monitoring.revision,
  );
  const activeAlerts =
    alerts.snapshot?.data.filter((alert) => Date.parse(alert.expires) > now) ??
    [];
  const rows = monitoring.snapshot?.data ?? [];
  return (
    <section className="monitor-panel" aria-labelledby="monitor-title">
      <div className="monitor-heading">
        <h3 id="monitor-title">Live monitoring</h3>
        <button className="secondary compact" onClick={monitoring.refresh}>
          Refresh
        </button>
      </div>
      <div className="nws-banner" role="status">
        <strong>NWS · HAMMOND</strong>
        {alerts.status === "reconnecting" && (
          <span>
            Reconnecting ·{" "}
            {alerts.snapshot ? "cached snapshot" : "alerts unavailable"}
          </span>
        )}
        {activeAlerts.map((a) => (
          <p key={a.id}>
            {a.event} · until {centralTime.format(new Date(a.expires))} CT
          </p>
        ))}
        {!activeAlerts.length && alerts.status === "connected" && (
          <span>No active alerts</span>
        )}
        {!alerts.snapshot && alerts.status === "connecting" && (
          <span>Connecting</span>
        )}
      </div>
      <div className="monitor-state mono" role="status">
        {monitoring.status === "connected"
          ? `USGS · checked ${centralTime.format(monitoring.snapshot!.updated)} CT`
          : monitoring.status === "reconnecting"
            ? `USGS · reconnecting · ${rows.length ? "cached snapshot" : "no snapshot"}`
            : "USGS · connecting"}
      </div>
      {Object.entries(sites).map(([id, label]) => {
        const station = rows.filter((r) => r.site === id);
        const reading = station[0];
        const age = reading ? Math.max(0, now - Date.parse(reading.time)) : 0;
        const ageText = `${Math.floor(age / 60_000)}m ${Math.floor(age / 1000) % 60}s`;
        const stale = age > staleMs || monitoring.status === "reconnecting";
        return (
          <article className="gauge-station" key={id}>
            <div className="monitor-heading">
              <a
                href={`https://waterdata.usgs.gov/monitoring-location/USGS-${id}/`}
                target="_blank"
                rel="noreferrer"
              >
                {label}
              </a>
              <strong className="gauge-value mono">
                {reading ? `${reading.value.toFixed(2)} ft` : "—"}
              </strong>
            </div>
            <div className="mono gauge-provenance">
              USGS {id}
              {reading &&
                ` · ${reading.quality || "Quality unavailable"} · ${centralTime.format(new Date(reading.time))} CT`}
            </div>
            {reading ? (
              <>
                <div className="mono meta">
                  {stale && <strong className="amber-text">STALE · </strong>}Age{" "}
                  {ageText}
                </div>
                <Sparkline
                  rows={station.filter(
                    (r) => now - Date.parse(r.time) <= windowMs,
                  )}
                  now={now}
                />
                {id === "07375500" && <StageThresholds value={reading.value} />}
              </>
            ) : (
              <p className="mono meta">Stage unavailable</p>
            )}
          </article>
        );
      })}
    </section>
  );
}
