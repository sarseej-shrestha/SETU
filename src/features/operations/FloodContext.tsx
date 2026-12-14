import { useState } from "react";
import data from "./melamchi-observation.json";
import scenario from "../../../public/exercises/melamchi-corridor.json";
export const source =
  "https://www.un.org.np/map/landslides-impact-analysis-melamchi-municipality-bagmati-province-nepal-24-june-2021";
export function Readiness({
  stock,
  committed,
}: {
  stock: number;
  committed: boolean;
}) {
  const [people, setPeople] = useState(35),
    [time, setTime] = useState(300),
    [closure, setClosure] = useState(0);
  const times = [0, 120, 300, 600];
  const required = (t: number) =>
    (people * scenario.demand_ml_person_h * t) / 3600;
  const choices = [
    { label: "Dispatch from depot", start: Math.max(38, closure) + 40 + 20 },
    {
      label: "Inspect, then dispatch",
      start: Math.max(98 + 38, closure) + 40 + 20,
    },
  ];
  const available = Math.min(
    stock,
    scenario.small_pack_ml,
    scenario.crews[0].payload_ml,
  );
  return (
    <section>
      <h2 id="readiness">Forecasts and readiness</h2>
      <p>
        Exercise projection · issue time T+0 · valid through T+600 seconds. No
        issued river forecast available for this corridor. Threshold: meet the
        assumed cumulative water requirement.
      </p>
      <label>
        People{" "}
        <input
          type="number"
          min="1"
          max="500"
          value={people}
          onChange={(e) =>
            setPeople(Math.min(500, Math.max(1, Number(e.target.value))))
          }
        />
      </label>
      <label>
        Projection time
        <select value={time} onChange={(e) => setTime(Number(e.target.value))}>
          {times.map((t) => (
            <option key={t} value={t}>
              T+{t} seconds
            </option>
          ))}
        </select>
      </label>
      <label>
        Assumed crossing availability
        <select
          value={closure}
          onChange={(e) => setClosure(Number(e.target.value))}
        >
          <option value={0}>Clear throughout</option>
          <option value={240}>Reopens at T+240 s</option>
          <option value={600}>Closed through horizon</option>
        </select>
      </label>
      <svg
        viewBox="0 0 600 100"
        role="img"
        aria-label="Cumulative water demand rises with time"
      >
        <path d="M20 85 H580 M20 85 V10" stroke="#627168" fill="none" />
        <polyline
          points={times
            .map((t) =>
              [
                20 + (t * 560) / 600,
                85 -
                  (required(t) / Math.max(1, required(600))) *
                    (people / 500) *
                    75,
              ].join(","),
            )
            .join(" ")}
          fill="none"
          stroke="#20533e"
          strokeWidth="3"
        />
        {times.map((t) => (
          <circle
            key={t}
            cx={20 + (t * 560) / 600}
            cy={
              85 -
              (required(t) / Math.max(1, required(600))) * (people / 500) * 75
            }
            r={time === t ? 6 : 3}
            fill="#20533e"
          />
        ))}
      </svg>
      <table>
        <caption>Cumulative demand · liters</caption>
        <thead>
          <tr>
            {times.map((t) => (
              <th scope="col" key={t}>
                T+{t} s
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {times.map((t) => (
              <td key={t}>{(required(t) / 1000).toFixed(2)}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <p>
        Demand = people × 500 mL/hour × elapsed hours. Service starts after
        travel and setup. A single sealed 5 L load must fit the 6 L carrier and
        available stock.
      </p>
      {choices.map((c) => {
        const water =
          committed || available < 5000
            ? 0
            : Math.min(
                available,
                (Math.max(time - c.start, 0) *
                  Math.min(
                    scenario.staffed_ml_h,
                    people * scenario.demand_ml_person_h,
                  )) /
                  3600,
              );
        return (
          <article key={c.label}>
            <b>{c.label}</b>
            <p>
              Service begins at T+{c.start} s under this assumption.{" "}
              {(water / 1000).toFixed(2)} L service by selection ·{" "}
              {(Math.max(0, required(time) - water) / 1000).toFixed(2)} L unmet.
            </p>
          </article>
        );
      })}
      {committed && (
        <p>The carrier is committed. Readiness adds no new delivery.</p>
      )}
    </section>
  );
}
export function Satellite({
  selected,
  setSelected,
}: {
  selected: string;
  setSelected: (s: string) => void;
}) {
  const [date, setDate] = useState("2021-06-24");
  const [swipe, setSwipe] = useState(55);
  const extent = data.extent;
  const xy = (p: number[]) => [
    ((p[0] - extent[0]) / (extent[2] - extent[0])) * 500,
    ((extent[3] - p[1]) / (extent[3] - extent[1])) * 500,
  ];
  function outline(g: { type: string; coordinates: unknown }) {
    const groups = (
      g.type === "Polygon" ? [g.coordinates] : g.coordinates
    ) as number[][][][];
    return groups
      .flatMap((poly) =>
        poly.map(
          (r) =>
            r.map((p, i) => (i ? "L" : "M") + xy(p).join(",")).join(" ") + " Z",
        ),
      )
      .join(" ");
  }
  return (
    <>
      <h3>Historical satellite observations</h3>
      <label>
        Focus date for extent overlay
        <select value={date} onChange={(e) => setDate(e.target.value)}>
          <option>2021-06-14</option>
          <option>2021-06-24</option>
        </select>
      </label>
      <figure className="satellite-view">
        <div
          className="imagery-compare"
          style={{ ["--swipe" as string]: swipe + "%" }}
        >
          <img
            src="/melamchi/2021-06-24.jpg"
            width="360"
            height="336"
            alt="Terra MODIS true color over Melamchi on 2021-06-24"
          />
          <div className="imagery-before" aria-hidden="true">
            <img
              src="/melamchi/2021-06-14.jpg"
              width="360"
              height="336"
              alt=""
            />
          </div>
          <span className="imagery-tag before">14 Jun</span>
          <span className="imagery-tag after">24 Jun</span>
        </div>
        <label>
          Before / after imagery position
          <input
            type="range"
            min="8"
            max="92"
            value={swipe}
            onChange={(e) => setSwipe(Number(e.target.value))}
            aria-valuetext={`${swipe}% before image visible`}
          />
        </label>
        <figcaption>
          NASA GIBS Terra MODIS true color, 250 m source layer, shared WGS84
          bounds 85.50–85.65 E, 27.77–27.91 N. Visual comparison only — not
          change detection. Cloud and coarse resolution limit road
          interpretation. Acquisition time within each daily composite is
          unavailable.
        </figcaption>
      </figure>
      <p>
        <a href={source}>UNOSAT preliminary Melamchi assessment</a> ·
        Sentinel-2, 24 June 2021 at 05:10 UTC, 10 m. Orange shows the provider’s
        mapped landslide and debris extent. Fine dashed line shows its analyzed
        area. A separate inundation classification is unavailable in this
        extract.
      </p>
      <svg
        className="exposure-map"
        viewBox="0 0 500 500"
        role="img"
        aria-label="UNOSAT landslide extent and SETU road segments"
      >
        {date === "2021-06-24" && (
          <>
            <path
              d={outline(data.coverage)}
              fill="none"
              stroke="#627168"
              strokeDasharray="6 4"
            />
            <path
              d={outline(data.area)}
              fillRule="evenodd"
              fill="#b87524"
              fillOpacity=".6"
            />
          </>
        )}
        {data.assets.map((a) => (
          <polyline
            key={a.id}
            points={a.coordinates.map((p) => xy(p).join(",")).join(" ")}
            stroke={a.id === selected ? "#133b2b" : "#4f6460"}
            strokeWidth={a.id === selected ? 6 : 3}
            fill="none"
            onClick={() => setSelected(a.id)}
          />
        ))}
      </svg>
      <label>
        Inspect road segment
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {data.assets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      {data.assets
        .filter((a) => a.id === selected)
        .map((a) => (
          <p key={a.id}>
            <strong>{a.label}</strong> ·{" "}
            {date === "2021-06-14"
              ? "The June 24 interpretation was not available on this date"
              : a.covered
                ? a.intersects
                  ? "Intersects mapped extent"
                  : a.distance_m + " m from mapped extent"
                : "Coverage incomplete"}
            . Within 50 m triggers exercise field verification. Proximity
            establishes neither damage nor closure.
          </p>
        ))}
    </>
  );
}
