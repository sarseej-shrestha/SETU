import {
  BookOpen,
  ClipboardList,
  Compass,
  FileOutput,
  Layers,
  Map as MapIcon,
  Package,
  Settings2,
  Radio,
} from "lucide-react";
import { useState, useEffect } from "react";

export function BridgeMark() {
  return (
    <svg
      viewBox="0 0 52 36"
      width="47"
      height="34"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
    >
      <path d="M2 26h48M11 7v26M41 7v26M2 22Q9 18 11 10Q26 33 41 10Q45 19 50 22M18 19v7m8-5v5m8-7v7" />
    </svg>
  );
}
export type AtlasPoint = {
  id: string;
  lon: number;
  lat: number;
  label: string;
  detail: string;
  geometryOnly?: boolean;
};
export function RoutePlate({
  points,
  legs,
  caption,
}: {
  points: AtlasPoint[];
  legs: [string, string][];
  caption: string;
}) {
  const [selected, select] = useState("");
  const current =
    points.find((p) => p.id === selected) ??
    points.find((p) => !p.geometryOnly);
  if (!current)
    return (
      <p>
        No observation coordinates available. Reports can still be read in the
        timeline.
      </p>
    );
  const xs = points.map(
      (p) => p.lon * Math.cos((points[0].lat * Math.PI) / 180),
    ),
    ys = points.map((p) => p.lat);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const scale = Math.min(
    520 / Math.max(0.000001, maxX - minX),
    180 / Math.max(0.000001, maxY - minY),
  );
  const pos = (i: number) => [
    320 + (xs[i] - (maxX + minX) / 2) * scale,
    125 - (ys[i] - (maxY + minY) / 2) * scale,
  ];
  const index = new Map(points.map((p, i) => [p.id, i]));
  return (
    <figure className="route-plate">
      <div className="route-map">
        <svg viewBox="0 0 640 250" role="img" aria-label={caption}>
          {legs.map(([a, b], i) => {
            const l = index.get(a),
              r = index.get(b);
            if (l === undefined || r === undefined) return null;
            const [x, y] = pos(l),
              [u, v] = pos(r);
            return (
              <line
                key={i}
                x1={x}
                y1={y}
                x2={u}
                y2={v}
                stroke="currentColor"
                strokeWidth="4"
              />
            );
          })}
          {points
            .filter((p) => !p.geometryOnly)
            .map((p, i) => {
              const [x, y] = pos(index.get(p.id)!);
              return (
                <g key={p.id} onClick={() => select(p.id)}>
                  <circle
                    cx={x}
                    cy={y}
                    r={p === current ? 13 : 10}
                    fill={p === current ? "#19543d" : "#fcfaf3"}
                    stroke="#19543d"
                    strokeWidth="2"
                  />
                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="bold"
                    fill={p === current ? "white" : "#173e2e"}
                  >
                    {i + 1}
                  </text>
                  <title>{p.label}</title>
                </g>
              );
            })}
        </svg>
        <span className="north">↑ N</span>
      </div>
      <figcaption>
        <span className="atlas-label">{caption}</span>
        <div className="point-list">
          {points
            .filter((p) => !p.geometryOnly)
            .map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={current.id === p.id}
                onClick={() => select(p.id)}
              >
                {i + 1} · {p.label}
              </button>
            ))}
        </div>
        <strong>{current.label}</strong>
        <p>{current.detail}</p>
        <small>
          {current.lat.toFixed(5)}°, {current.lon.toFixed(5)}°
        </small>
      </figcaption>
    </figure>
  );
}
export type CorridorSetup = {
  pack_ml: number;
  small_pack_ml: number;
  crews: { id: string; payload_ml: number; duty: string }[];
  locations: { id: string; lat: number; lon: number }[];
  legs: { from: string; to: string; travel_s: number }[];
  sources: Record<string, { basis: string; status: string; as_of: string }>;
};
export function CorridorPlate({ setup }: { setup: CorridorSetup }) {
  return (
    <RoutePlate
      points={setup.locations.map((p, i) => ({
        ...p,
        label: ["Depot", "Inspection point", "Water entrance"][i],
        detail: setup.legs[i]
          ? `Next leg: ${setup.legs[i].travel_s} s of assumed exercise travel.`
          : "Service destination in this exercise.",
      }))}
      legs={setup.legs.map((l) => [l.from, l.to])}
      caption="Imported corridor · directed travel order"
    />
  );
}

const destinations = [
  ["case-index", "Incident", BookOpen],
  ["incident-evidence", "Situation", MapIcon],
  ["incident-planning", "Decisions", Compass],
  ["resource-ledger", "Resources", Package],
  ["incident-field", "Field execution", ClipboardList],
  ["recovery", "Recovery", Layers],
  ["handover", "Handover", FileOutput],
  ["exercise-setup", "Incident setup", Settings2],
  ["source-watch", "Source watch", Radio],
] as const;
export function DeskIndex() {
  const [shown, setShown] = useState<string[]>([]),
    [active, setActive] = useState("");
  useEffect(() => {
    const pane = document.querySelector(".desk-content");
    if (!pane) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const sections = destinations.flatMap(([id]) => {
        const el = document.getElementById(id);
        return el && el.getClientRects().length
          ? [{ id, y: el.getBoundingClientRect().top }]
          : [];
      });
      const ids = sections.map((s) => s.id);
      setShown((old) => (old.join() === ids.join() ? old : ids));
      setActive(
        sections.filter((s) => s.y <= 100).sort((a, b) => b.y - a.y)[0]?.id ??
          sections[0]?.id ??
          "",
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(pane, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "open"],
    });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return (
    <nav aria-label="Workspace index">
      {destinations
        .filter(([id]) => shown.includes(id))
        .map(([id, label, Icon]) => (
          <a
            href={"#" + id}
            key={id}
            aria-current={active === id ? "location" : undefined}
          >
            <Icon aria-hidden="true" size={17} strokeWidth={1.6} />
            {label}
          </a>
        ))}
    </nav>
  );
}

export function PackFit({ setup }: { setup: CorridorSetup }) {
  return (
    <div className="load-fit">
      {setup.crews
        .filter((c) => c.duty === "deliver" || c.duty === "both")
        .map((c) => (
          <div key={c.id}>
            <b>
              {c.id} · {c.payload_ml / 1000} L carrying limit
            </b>
            {[setup.pack_ml, setup.small_pack_ml]
              .filter((q) => q > 0)
              .map((q) => (
                <div className="pack-row" key={q}>
                  <span>{q / 1000} L pack</span>
                  <meter
                    aria-label={q / 1000 + " L pack"}
                    min={0}
                    max={Math.max(c.payload_ml, setup.pack_ml)}
                    value={q}
                  />
                  <strong>
                    {q > c.payload_ml ? "Exceeds limit" : "Fits carrier"}
                  </strong>
                </div>
              ))}
          </div>
        ))}
    </div>
  );
}

export function ConnectionState() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const refresh = () => setOnline(navigator.onLine);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, []);
  return (
    <span className="connection-state" role="status">
      {online ? "Network available" : "Offline · local queue"}
    </span>
  );
}
