import { useState } from "react";
import type { Scenario, Statuses } from "../types";
import { analyze } from "../lib/graph";
import { floodWidth } from "../features/anticipate/spatial";
import { ZoomIn, ZoomOut, LocateFixed } from "lucide-react";
interface Props {
  scenario: Scenario;
  statuses: Statuses;
  severity: number;
  exposed: string[];
  selected: string;
  onSelect: (id: string) => void;
  route: string[];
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
  critical,
  priority = [],
  onNode,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const metrics = analyze(s, statuses);
  const river = s.river.map((p) => p.join(",")).join(" ");
  return (
    <div className="map-frame">
      <div className="map-top">
        <span className="live-dot" /> INFRASTRUCTURE NETWORK{" "}
        <span className="map-tag">LOCAL · OFFLINE</span>
      </div>
      <svg
        className="network-map"
        viewBox={`${500 - 500 / zoom} ${325 - 325 / zoom} ${1000 / zoom} ${650 / zoom}`}
        aria-label="Interactive synthetic infrastructure map"
        role="group"
      >
        <defs>
          <pattern
            id="grid"
            width="38"
            height="38"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M38 0H0V38"
              fill="none"
              stroke="#24352e"
              strokeWidth=".7"
            />
          </pattern>
          <filter id="glow">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <rect width="1000" height="650" fill="#14231f" />
        <rect width="1000" height="650" fill="url(#grid)" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <path
            key={i}
            d={`M${i * 170 - 140} 0L${i * 170 + 100} 650`}
            stroke="#26392e"
            strokeWidth="24"
            opacity=".35"
          />
        ))}
        <path
          d="M0 450Q250 380 400 420T1000 570"
          fill="none"
          stroke="#354333"
          strokeWidth="65"
          opacity=".22"
        />
        {severity > 0 && (
          <polyline
            points={river}
            fill="none"
            stroke="#208eac"
            strokeOpacity=".2"
            strokeWidth={floodWidth(severity) * 2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        <polyline
          points={river}
          fill="none"
          stroke="#23576a"
          strokeWidth="23"
          strokeLinejoin="round"
        />
        <polyline
          points={river}
          fill="none"
          stroke="#3c8190"
          strokeWidth="2"
          strokeDasharray="5 8"
        />
        <text
          x="560"
          y="295"
          transform="rotate(84 560 295)"
          className="river-label"
        >
          SIMULATED RIVER CORRIDOR
        </text>
        {s.roads.map((r) => {
          const a = s.nodes.find((n) => n.id === r.from)!.xy,
            b = s.nodes.find((n) => n.id === r.to)!.xy,
            state = statuses[r.id] ?? "operational",
            color = route.includes(r.id)
              ? "var(--focus)"
              : state === "closed"
                ? "var(--danger)"
                : state === "uncertain"
                  ? "var(--warning)"
                  : exposed.includes(r.id)
                    ? "var(--warning)"
                    : "var(--road)";
          return (
            <g
              key={r.id}
              role="button"
              tabIndex={0}
              aria-label={`Select ${r.name}`}
              aria-description={`${state}${exposed.includes(r.id) ? ", flood exposed" : ""}`}
              onClick={() => onSelect(r.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(r.id);
                }
              }}
              className="road"
            >
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke="#0b1816"
                strokeWidth="12"
              />
              {selected === r.id && (
                <line
                  x1={a[0]}
                  y1={a[1]}
                  x2={b[0]}
                  y2={b[1]}
                  stroke="#fff"
                  strokeWidth="10"
                  opacity=".2"
                />
              )}
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke={color}
                strokeWidth={route.includes(r.id) ? 5 : 3}
                strokeDasharray={
                  state === "closed"
                    ? "8 5"
                    : state === "uncertain"
                      ? "2 5"
                      : exposed.includes(r.id)
                        ? "12 3"
                        : undefined
                }
              />
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke="transparent"
                strokeWidth="28"
                vectorEffect="non-scaling-stroke"
              />
              {r.bridge && (
                <g
                  transform={`translate(${(a[0] + b[0]) / 2},${(a[1] + b[1]) / 2})`}
                >
                  <rect
                    x="-11"
                    y="-9"
                    width="22"
                    height="18"
                    rx="4"
                    fill="#182825"
                    stroke={color}
                  />
                  <text textAnchor="middle" y="4" fill="#e3efed" fontSize="13">
                    ≋
                  </text>
                </g>
              )}
              {priority.includes(r.id) && (
                <circle
                  cx={(a[0] + b[0]) / 2}
                  cy={(a[1] + b[1]) / 2}
                  r="19"
                  stroke="var(--warning)"
                  strokeWidth="3"
                  fill="none"
                />
              )}
              {critical.includes(r.id) && (
                <circle
                  cx={(a[0] + b[0]) / 2}
                  cy={(a[1] + b[1]) / 2}
                  r="3"
                  fill="#e7bd72"
                />
              )}
            </g>
          );
        })}
        {s.nodes.map((n) => {
          const access = metrics.communities.find((c) => c.id === n.id);
          const cut = access && !access.hospital && !access.shelter;
          const color =
            n.kind === "hospital"
              ? "var(--medical)"
              : n.kind === "shelter"
                ? "var(--shelter)"
                : cut
                  ? "var(--danger)"
                  : "var(--accent)";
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
                r="26"
                stroke="transparent"
                strokeWidth="18"
                vectorEffect="non-scaling-stroke"
                fill={color}
                opacity=".07"
              />
              <circle
                cx={n.xy[0]}
                cy={n.xy[1]}
                r={n.kind === "community" ? 7 : 12}
                fill="#10201d"
                stroke={color}
                strokeWidth="2"
              />
              {n.kind !== "community" && (
                <text
                  x={n.xy[0]}
                  y={n.xy[1] + 4}
                  textAnchor="middle"
                  fill={color}
                  fontSize="12"
                  fontWeight="700"
                >
                  {n.kind === "hospital" ? "+" : "⌂"}
                </text>
              )}
              <text
                x={n.xy[0] > 740 ? n.xy[0] - 15 : n.xy[0] + 15}
                y={n.xy[1] - 14}
                textAnchor={n.xy[0] > 740 ? "end" : "start"}
                className="place-label"
              >
                {n.name}
              </text>
              {cut && (
                <text
                  x={n.xy[0] > 740 ? n.xy[0] - 15 : n.xy[0] + 15}
                  textAnchor={n.xy[0] > 740 ? "end" : "start"}
                  y={n.xy[1] + 2}
                  fill="var(--danger)"
                  fontSize="10"
                >
                  NO CONFIRMED SERVICE ACCESS
                </text>
              )}
            </g>
          );
        })}
        <text x="40" y="610" className="region-label">
          {s.id === "louisiana"
            ? "HAMMOND / TANGIPAHOA"
            : "NEPAL / ILLUSTRATIVE VALLEY"}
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
      <div className="compass">
        N<br />↑
      </div>
      <div className="map-legend">
        <span>
          <i className="dot mint" />
          Operational
        </span>
        <span>
          <i className="dot coral" />
          Closed
        </span>
        <span>
          <i className="dot amber" />
          Uncertain / exposed
        </span>
        <span>
          <i className="dot blue" />
          Medical
        </span>
        <span>
          <i className="dot purple" />
          Shelter
        </span>
      </div>
      <div className="map-credit">
        Synthetic planning network · Illustrative coordinates · Not for
        navigation
      </div>
    </div>
  );
}
