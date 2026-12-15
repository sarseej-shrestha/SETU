import { useEffect, useState } from "react";
const feed =
  "https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?f=json&monitoring_location_id=USGS-07375500,USGS-07375300&parameter_code=00065,00060&limit=30";
const sites = { "07375500": "at Robert", "07375300": "near Kentwood" };
const cache = "setu-usgs-v1";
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
      !Object.hasOwn(sites, site) ||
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
export default function Gauges({
  onObservation,
}: {
  onObservation: (time: string) => void;
}) {
  const [rows, setRows] = useState<Reading[]>(() => {
    try {
      return observations(JSON.parse(localStorage.getItem(cache) || "null"));
    } catch {
      return [];
    }
  });
  const [state, setState] = useState("loading"),
    [refresh, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 8000);
    setState("loading");
    fetch(feed, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data = await res.json(),
          values = observations(data);
        if (!values.length) throw Error();
        if (!active) return;
        setRows(values);
        onObservation(values[0].time);
        setState("loaded");
        try {
          localStorage.setItem(cache, JSON.stringify(data));
        } catch {
          /* storage optional */
        }
      })
      .catch(() => {
        if (active) setState("offline");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh, onObservation]);
  return (
    <section className="evidence gauges">
      <h2>Real observations · Tangipahoa River</h2>
      <p role="status">
        {state === "loading"
          ? "Checking USGS…"
          : state === "loaded"
            ? "USGS Water Data · latest instantaneous values"
            : rows.length
              ? "Live data unavailable — showing cached observations"
              : "Live data unavailable — no cached readings"}
      </p>
      <table className="compact-table gauge-readings">
        <thead>
          <tr>
            <th>Station / parameter</th>
            <th>Reading</th>
            <th>Observation</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(sites).flatMap(([site, name]) =>
            ["00065", "00060"].map((code) => {
              const reading = rows.find(
                (value) => value.site === site && value.code === code,
              );
              const stale =
                reading && Date.now() - Date.parse(reading.time) > 7200000;
              return (
                <tr key={`${site}-${code}`}>
                  <td>
                    {name} · {code === "00065" ? "Stage" : "Discharge"}
                  </td>
                  <td className="mono">
                    {reading
                      ? `${reading.value} ${code === "00065" ? "ft" : "ft³/s"}`
                      : "—"}
                  </td>
                  <td className="mono">
                    <a
                      href={`https://waterdata.usgs.gov/monitoring-location/USGS-${site}/`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      USGS {site}
                    </a>
                    {reading
                      ? ` · ${reading.quality || "Quality unavailable"} · ${centralTime.format(new Date(reading.time))} CT`
                      : " · Unavailable"}
                    {stale && (
                      <>
                        {" "}
                        · <strong>Stale</strong> ({reading.time.slice(0, 10)})
                      </>
                    )}
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
      <a href={feed} target="_blank" rel="noreferrer">
        USGS source data
      </a>{" "}
      ·{" "}
      <button
        className="secondary"
        disabled={state === "loading"}
        onClick={() => reload((n) => n + 1)}
      >
        Refresh gauges
      </button>
      <p>Station datum · synthetic stage modeled independently</p>
    </section>
  );
}
