import { useState } from "react";
import type { Scenario, Statuses } from "../types";
import { floodWidth } from "../features/anticipate/spatial";
import { analyze } from "../lib/graph";
import { ZoomIn, ZoomOut, LocateFixed } from "lucide-react";
interface Props {
  scenario: Scenario;
  statuses: Statuses;
  severity: number;
  exposed: string[];
  selected: string;
  onSelect: (id: string) => void;
  route: string[];
  repairs?: string[];
  candidates?: string[];
  critical: string[];
  priority?: string[];
  onNode: (id: string) => void;
}
export default function NetworkMap({
  scenario: s,
  statuses,
  severity,
  exposed,
  selected,
  onSelect,
  route,
  repairs = [],
  candidates = [],
  critical,
  priority = [],
  onNode,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const metrics = analyze(s, statuses);
  const accessById = new Map(
    metrics.communities.map(
      (c) => [c.id, c] as [string, (typeof metrics.communities)[number]],
    ),
  );
  function nodeColor(n: (typeof s.nodes)[number]) {
    const access = accessById.get(n.id);
    if (!access) return "#5f6e7a";
    if (access.hospital && access.shelter) return "#3fb68b";
    if (access.hospital || access.shelter) return "#e8a13a";
    return "#e5484d";
  }
  return (
    <div className="map-frame">
      <div className="map-top">
        <span className="live-dot" /> INFRASTRUCTURE NETWORK
        <span className="map-tag">LOCAL · OFFLINE</span>
      </div>
      <svg
        className="network-map"
        viewBox={`${500 - 500 / zoom} ${325 - 325 / zoom} ${1000 / zoom} ${650 / zoom}`}
        aria-label="Infrastructure network"
        role="group"
      >
        <rect width="1000" height="650" fill="#10161c" />
        <path
          d={`M${s.river.map((p) => p.join(" ")).join(" L")}`}
          fill="none"
          stroke="#0d1b26"
          strokeWidth="26"
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity="1"
        />
        <path
          d={`M${s.river.map((p) => p.join(" ")).join(" L")}`}
          fill="none"
          stroke="var(--water)"
          strokeWidth={floodWidth(severity) * 2}
          strokeLinejoin="round"
          opacity="0.18"
        />
        {s.roads.map((r) => {
          const a = s.nodes.find((n) => n.id === r.from)!.xy,
            b = s.nodes.find((n) => n.id === r.to)!.xy,
            state = statuses[r.id] ?? "operational",
            isClosed = state === "closed",
            isExposed = exposed.includes(r.id),
            inRoute = route.includes(r.id),
            repaired = repairs.includes(r.id),
            candidate = candidates.includes(r.id);
          let color =
            state === "closed"
              ? "#e5484d"
              : state === "uncertain"
                ? "#e8a13a"
                : isExposed && !repaired
                  ? "#e8a13a"
                  : r.bridge
                    ? "rgba(255, 255, 255, 0.28)"
                    : "rgba(255, 255, 255, 0.14)";
          if (inRoute || selected === r.id) color = "var(--accent)";
          return (
            <g
              key={r.id}
              role="button"
              tabIndex={0}
              aria-label={`Select ${r.name}`}
              aria-description={`${state}${isExposed ? ", flood exposed" : ""}`}
              onClick={() => onSelect(r.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(r.id);
                }
              }}
              className="road"
              aria-pressed={selected === r.id}
            >
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke="transparent"
                strokeWidth="28"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke={color}
                strokeWidth={inRoute ? 5 : 3}
                strokeDasharray={
                  !repaired &&
                  (state === "uncertain" || (isExposed && !isClosed))
                    ? "8 5"
                    : undefined
                }
                className="road-line"
              />
              {(candidate || repaired) && (
                <line
                  x1={a[0]}
                  y1={a[1]}
                  x2={b[0]}
                  y2={b[1]}
                  stroke={repaired ? "var(--accent)" : "var(--at-risk)"}
                  strokeWidth="5"
                  pathLength={repaired ? 1 : undefined}
                  strokeDasharray={candidate ? "8 5" : undefined}
                  className={repaired ? "repair-draw" : undefined}
                />
              )}
              {r.bridge && !isClosed && (
                <g
                  transform={`translate(${(a[0] + b[0]) / 2},${(a[1] + b[1]) / 2})`}
                >
                  <rect
                    x="-10"
                    y="-8"
                    width="20"
                    height="16"
                    rx="2"
                    fill="#10161c"
                    stroke={color}
                    strokeWidth="1.5"
                  />
                  <text
                    textAnchor="middle"
                    y="3.5"
                    fill="#e6ebef"
                    fontSize="11"
                    fontFamily="var(--mono)"
                  >
                    ≋
                  </text>
                </g>
              )}
              {isClosed && (
                <text
                  x={(a[0] + b[0]) / 2}
                  y={(a[1] + b[1]) / 2 + 4}
                  textAnchor="middle"
                  fill="var(--disrupted)"
                  className="closure-mark"
                  aria-hidden="true"
                  fontSize="13"
                  fontFamily="var(--mono)"
                  fontWeight="590"
                >
                  ✕
                </text>
              )}
              {critical.includes(r.id) && (
                <circle
                  cx={(a[0] + b[0]) / 2}
                  cy={(a[1] + b[1]) / 2}
                  r="3"
                  fill="#e8a13a"
                />
              )}
              {priority.includes(r.id) && !critical.includes(r.id) && (
                <circle
                  cx={(a[0] + b[0]) / 2}
                  cy={(a[1] + b[1]) / 2}
                  r="5"
                  fill="none"
                  stroke="#e8a13a"
                  strokeWidth="2"
                />
              )}
            </g>
          );
        })}
        {s.nodes.map((n) => {
          const color = nodeColor(n);
          return (
            <g
              key={n.id}
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${n.name}`}
              onClick={() => onNode(n.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onNode(n.id);
                }
              }}
              className="node"
            >
              <circle
                cx={n.xy[0]}
                cy={n.xy[1]}
                r={n.kind === "community" ? 7 : 10}
                fill="transparent"
                stroke={color}
                strokeWidth="2"
                className="node-mark"
              />
              {n.kind !== "community" && (
                <text
                  x={n.xy[0]}
                  y={n.xy[1] + 4}
                  textAnchor="middle"
                  fill="#e6ebef"
                  fontSize="11"
                  fontFamily="var(--mono)"
                  fontWeight="590"
                >
                  {n.kind === "hospital" ? "+" : "⌂"}
                </text>
              )}
              <text
                x={n.xy[0]}
                y={n.xy[1] + (n.id === "n6" || n.id === "n4" ? 24 : -15)}
                textAnchor="middle"
                className="place-label"
              >
                {n.name}
              </text>
            </g>
          );
        })}
        <text x="14" y="636" className="region-label">
          {s.id === "louisiana" ? "HAMMOND / TANGIPAHOA" : "NEPAL / MELAMCHI"}
        </text>
      </svg>
      <div className="map-controls">
        <button
          aria-label="Zoom in"
          onClick={() => setZoom(Math.min(1.8, zoom + 0.2))}
        >
          <ZoomIn size={17} />
        </button>
        <button
          aria-label="Zoom out"
          onClick={() => setZoom(Math.max(1, zoom - 0.2))}
        >
          <ZoomOut size={17} />
        </button>
        <button aria-label="Reset map view" onClick={() => setZoom(1)}>
          <LocateFixed size={17} />
        </button>
      </div>
      <div className="map-legend">
        <span>
          <span style={{ color: "#3fb68b" }}>■</span> OPERATIONAL
        </span>
        <span>
          <span style={{ color: "#e5484d" }}>■</span> DISRUPTED
        </span>
        <span>
          <span style={{ color: "#e8a13a" }}>■</span> AT RISK
        </span>
        <span>
          <span style={{ color: "#4e8af7" }}>━</span> SELECTED
        </span>
      </div>
    </div>
  );
}
