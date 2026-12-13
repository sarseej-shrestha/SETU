import { useState } from "react";
import {
  bounds,
  categories,
  csv,
  geo,
  issue,
  keys,
  readCsv,
  readLocations,
  type Settings,
} from "./regionalInputs";
import type { State } from "./Compare";
const link = (data: string, type: string) =>
  "data:" + type + ";charset=utf-8," + encodeURIComponent(data);
const age = (date: string) =>
  Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 86400000));
export default function RegionalSetup({
  state,
  coordinator,
  busy,
  apply,
}: {
  state: State;
  coordinator: boolean;
  busy: boolean;
  apply: (settings: Settings, trajectory: string) => void;
}) {
  const [settings, setSettings] = useState(() => readCsv(csv)),
    [trajectory, setTrajectory] = useState("sustained"),
    [message, setMessage] = useState("");
  const editable = state.mode === "exercise" && !state.prepared && coordinator;
  const errors = keys.map((k) => issue(k, settings[k]));
  async function upload(file: File | undefined, kind: string) {
    if (!file) return;
    try {
      if (file.size > 32768) throw Error("Maximum file size 32 KiB.");
      const text = await file.text();
      setSettings(
        kind === "CSV" ? readCsv(text) : readLocations(text, settings),
      );
      setMessage(kind + " loaded. Review values before applying.");
    } catch (error) {
      setMessage(String(error));
    }
  }
  return (
    <details>
      <summary>Robert sector · regional setup and readiness</summary>
      <p>
        Tangipahoa Parish, America/Chicago. 13 mapped road nodes, 20 directed
        segments, three disconnected components. © OpenStreetMap contributors ·{" "}
        <a href="https://www.openstreetmap.org/copyright">ODbL</a> · retrieved
        2026-11-29 ({age("2026-11-29")} days ago).
      </p>
      <p>
        Measured context: ROBL1 stage 6.41 ft on 2026-11-30 at 02:30 UTC.
        Historical GFM window from 2024-02-27: zero flood pixels among 14
        eligible pixels. Neither source establishes the crossing status.
      </p>
      <p>
        Live use blocked: verified site entrance and access permission, surveyed
        travel times, disjoint population demand, current staff and stock, and a
        gauge-to-road impact mapping are unknown. The mobile water entrance at
        OSM node 123997815 is an exercise assignment.
      </p>
      {editable ? (
        <>
          <p>
            Set inputs for this exercise incident. CSV accepts all five inputs.
            GeoJSON supplies stock, inspection duration and throughput at the
            three fixed road nodes.
          </p>
          <a download="setup.csv" href={link(csv, "text/csv")}>
            Download CSV template
          </a>
          {" · "}
          <a
            download="locations.geojson"
            href={link(geo, "application/geo+json")}
          >
            Download GeoJSON template
          </a>
          {["CSV", "GeoJSON"].map((kind) => (
            <label key={kind}>
              Import {kind}
              <input
                type="file"
                accept={kind === "CSV" ? ".csv" : ".geojson,.json"}
                onChange={(e) => void upload(e.target.files?.[0], kind)}
              />
            </label>
          ))}
          {keys.map((k, i) => {
            const entry = settings[k];
            const update = (field: string, value: string) =>
              setSettings({ ...settings, [k]: { ...entry, [field]: value } });
            return (
              <fieldset key={k}>
                <legend>
                  {k} ({entry.unit})
                </legend>
                <label>
                  Value for {k}
                  <input
                    type="number"
                    min={bounds[k][0]}
                    max={bounds[k][1]}
                    value={entry.value}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        [k]: {
                          ...entry,
                          value: e.target.value,
                          provenance: "operator supplied",
                          source: "Operator setup",
                          date: new Date().toISOString().slice(0, 10),
                        },
                      })
                    }
                  />
                </label>
                <label>
                  Provenance
                  <select
                    value={entry.provenance}
                    onChange={(e) => update("provenance", e.target.value)}
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Source
                  <input
                    value={entry.source}
                    onChange={(e) => update("source", e.target.value)}
                  />
                </label>
                <label>
                  Source date
                  <input
                    type="date"
                    value={entry.date}
                    onChange={(e) => update("date", e.target.value)}
                  />
                </label>
                {errors[i] || "Present · " + age(entry.date) + " days old"}
              </fieldset>
            );
          })}
          <label>
            Scripted restriction
            <select
              value={trajectory}
              onChange={(e) => setTrajectory(e.target.value)}
            >
              <option value="sustained">Possible full-horizon closure</option>
              <option value="temporary">
                Possible closure until second 240
              </option>
              <option value="clear">Open throughout</option>
            </select>
          </label>
          <button
            disabled={busy || errors.some(Boolean)}
            onClick={() => apply(settings, trajectory)}
          >
            Prepare Robert exercise
          </button>
          <p role="status">{message}</p>
        </>
      ) : (
        <p>
          {state.input?.district === "robert-exercise.v1"
            ? "Applied input values and provenance appear under Compare policies."
            : state.prepared
              ? "This incident already has planning inputs."
              : "A coordinator can configure this package in an exercise incident."}
        </p>
      )}
    </details>
  );
}
export type Recommendation = {
  status: string;
  policy: null | { initial: string[]; branches: Record<string, string[]> };
  worlds?: { world: string; coverage: string; loss: string; cost: number }[];
};
export type Analysis = {
  objective?: string;
  nominal: Record<string, Recommendation>;
  variations: (Recommendation & { dimension: string; percent: number })[];
};
function describe(r: Recommendation) {
  if (!r.policy) return r.status;
  return (
    (r.policy.initial.join(", ") || "Wait or continue") +
    "; " +
    Object.entries(r.policy.branches)
      .map(([o, cs]) => o + " → " + (cs.join(", ") || "stop"))
      .join(" / ")
  );
}
export function RegionalComparison({ result }: { result: Analysis }) {
  const objective = result.objective ?? "water.v1";
  const base = result.nominal[objective];
  return (
    <section>
      <h4>Objectives on this solve snapshot</h4>
      <details>
        <summary>Compare both priorities on these inputs</summary>
        <p>
          When worst-case service ties, v1 prefers lower operating cost. Leximax
          first improves losses in the remaining modeled worlds, which can
          justify paying for inspection. For example, if a closed crossing
          prevents all service, inspecting can still help when the crossing
          proves open. Exercise coordinators can request a ranked solve under
          either objective before approval.
        </p>
        {Object.entries(result.nominal).map(([id, r]) => (
          <article key={id}>
            <strong>{id}</strong>
            <p>
              {describe(r)} · {r.status}
            </p>
            {r.worlds?.map((w, i) => (
              <p key={i}>
                {w.world}: {w.loss} unmet people-hours · {w.coverage} deadline
                coverage · cost {w.cost}
              </p>
            ))}
          </article>
        ))}
      </details>
      <h4>
        One-input sensitivity · {objective === "water.v1" ? "v1" : "leximax v2"}
      </h4>
      <p>
        Exercise bounds of 75% and 125% of the submitted values, rounded up.
        Compare crew actions and observed branches. Timing can move even when
        the actions stay stable. No probabilities assigned.
      </p>
      <details>
        <summary>Inspect changes in travel, time, demand and capacity</summary>
        <ul>
          {result.variations.map((r) => (
            <li key={r.dimension + r.percent}>
              {r.dimension} {r.percent}% ·{" "}
              {r.status === "complete_within_declared_space" &&
              base.status === r.status
                ? describe(r) === describe(base)
                  ? "same actions"
                  : "changed actions"
                : "incomplete comparison"}{" "}
              · {describe(r)}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
