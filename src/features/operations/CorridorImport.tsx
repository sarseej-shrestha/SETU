import { PackFit, CorridorPlate, type CorridorSetup } from "./Atlas";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Preview = {
  depot: string;
  stock_ml: number;
  horizon_s: number;
  deadline_s: number;
  actions: {
    id: string;
    duration_s: number;
    load_ml: number;
    alternate_loads_ml?: number[];
  }[];
  worlds: {
    id: string;
    outcomes: string[];
    closures: [string, number, number][];
  }[];
  services: { people: number; rate_ml_h: number; throughput_ml_h: number }[];
  safe_wait: string[];
  edges: { start: string; end: string; seconds: number }[];
  crews: {
    id: string;
    node: string;
    available_s: number;
    payload_ml: number;
    capabilities: string[];
  }[];
  assumptions: string[];
};

export default function CorridorImport({
  db,
  org,
  current,
  onSaved,
}: {
  db: SupabaseClient;
  org: string;
  current?: { id: string; revision: number };
  onSaved: (id: string) => void;
}) {
  const [raw, setRaw] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [reviewedRevision, setReviewedRevision] = useState<number | null>(null),
    [confirmed, confirm] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [request, setRequest] = useState(() => crypto.randomUUID());
  const edit = (text: string) => {
    setRaw(text);
    setPreview(null);
    confirm(false);
    setMessage("");
    setRequest(crypto.randomUUID());
  };
  async function submit(create: boolean) {
    setBusy(true);
    try {
      const document = JSON.parse(raw);
      const { data, error } = create
        ? await db.rpc("import_corridor", {
            org,
            request,
            document,
            confirmed,
            incident: current?.id ?? null,
            expected: reviewedRevision,
          })
        : await db.rpc("preview_corridor", { org, document });
      if (error) throw Error(error.message);
      if (create) {
        edit("");
        onSaved(data.id);
        setMessage("Exercise inputs confirmed by server.");
      } else {
        setPreview(data);
        setReviewedRevision(current?.revision ?? null);
        confirm(false);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const site = preview?.services[0];
  const setup: CorridorSetup | null = preview ? JSON.parse(raw) : null;
  return (
    <details>
      <summary>
        {current
          ? "Review or revise imported exercise inputs"
          : "Import a water corridor exercise"}
      </summary>
      <p>
        Use three mapped locations in travel order: depot, observation point and
        water entrance. Supply two directed legs, one or two crews, a physical
        lot and dated sources. Import only creates exercise resources. Preview
        checks the file before any write.
      </p>
      <a href="/exercises/melamchi-corridor.json" download>
        Download an editable example with mapped Melamchi roads
      </a>
      <fieldset disabled={busy}>
        <label>
          1 · Exercise JSON file
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                if (f.size > 20000) {
                  edit("");
                  setMessage("Exercise files must be under 20 kB.");
                } else edit(await f.text());
              }
            }}
          />
        </label>
        <label>
          Corridor document
          <textarea
            maxLength={20000}
            value={raw}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <button disabled={!raw.trim()} onClick={() => void submit(false)}>
          Preview corridor
        </button>
        {message && (
          <p role="status" className="form-feedback">
            {message}
          </p>
        )}
        {preview && site && setup && (
          <>
            <h4>2 · Validated route</h4>
            <CorridorPlate setup={setup} />
            <p>
              <strong>Geography · {setup.sources.geography.status}</strong>{" "}
              {setup.sources.geography.basis}
            </p>
            <h4>3 · Review operational assumptions</h4>
            <dl className="source-ledger">
              {Object.entries(setup.sources)
                .filter(([k]) => k !== "geography")
                .map(([name, source]) => (
                  <div key={name}>
                    <dt>
                      {name} · {source.status}
                    </dt>
                    <dd>
                      {source.basis} <small>{source.as_of}</small>
                    </dd>
                  </div>
                ))}
            </dl>
            <p>
              {site.people} people × {site.rate_ml_h} mL per person-hour over{" "}
              {preview.horizon_s} seconds requires{" "}
              {(
                (site.people * site.rate_ml_h * preview.horizon_s) /
                3600000
              ).toFixed(2)}{" "}
              L for the full interval. Physical stock {preview.stock_ml / 1000}{" "}
              L; staffed throughput {site.throughput_ml_h / 1000} L/h. Access
              and activation delay reduce actual service time.
            </p>
            <p>
              One delivery may carry{" "}
              {[
                preview.actions[0].load_ml,
                ...(preview.actions[0].alternate_loads_ml ?? []),
              ]
                .map((x) => x / 1000 + " L")
                .join(" or ")}
              . Setup takes {preview.actions[0].duration_s} seconds; the
              observer needs {preview.actions[1].duration_s} seconds after
              arrival. Deadline: second {preview.deadline_s}.
            </p>
            <PackFit setup={setup} />
            {preview.worlds.map((w) => (
              <p key={w.id}>
                {w.id}:{" "}
                {w.closures
                  .map(
                    ([edge, lo, hi]) =>
                      edge + " restricted from second " + lo + " to " + hi,
                  )
                  .join(", ") || "no restricted leg"}{" "}
                · possible reports: {w.outcomes.join(", ")}.
              </p>
            ))}
            <ul>
              {preview.edges.map((e) => (
                <li key={e.start}>
                  {e.start} → {e.end}: {e.seconds} seconds
                </li>
              ))}
              {preview.crews.map((c) => (
                <li key={c.id}>
                  {c.id} starts at {c.node}, available at {c.available_s}{" "}
                  seconds, payload {c.payload_ml / 1000} L ·{" "}
                  {c.capabilities.join(", ")}
                </li>
              ))}
              {preview.assumptions.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              I reviewed the source dates, access, current stock, crew positions
              and observation model for this exercise. Confirmation expires
              after 12 hours.
            </label>
            <button
              disabled={
                !confirmed || reviewedRevision !== (current?.revision ?? null)
              }
              onClick={() => void submit(true)}
            >
              {current
                ? "Supersede unapproved inputs"
                : "Create corridor exercise"}
            </button>
          </>
        )}
      </fieldset>
      <p role="status">{busy ? "Waiting for server…" : ""}</p>
    </details>
  );
}
