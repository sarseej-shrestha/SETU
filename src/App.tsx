import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutDashboard,
  BookOpen,
  PanelLeft,
  MapPinned,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Waves,
  Wrench,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { scenarios } from "./data/scenarios";
import { analyze, bottlenecks, shortestPath } from "./lib/graph";
import { optimize } from "./lib/optimization";
import { exposure } from "./features/anticipate/spatial";
import {
  initialState,
  stepNames,
  stepState,
} from "./features/respond/simulation";
import { Analysis } from "./components/Analysis";
import Appendix, { version } from "./components/Appendix";
import Gauges, { centralTime, useWaterMonitoring } from "./components/Gauges";
import { failures, seed, runs } from "./lib/audit";
import Bridge from "./components/Bridge";
import NetworkMap from "./components/NetworkMap";
import type { Incident, Status, Statuses } from "./types";
const pages = ["Overview", "Anticipate", "Respond", "Recover", "Methodology"];
const viewIcons = [LayoutDashboard, Waves, Radio, Wrench, BookOpen];
const sidebarKey = "setu-console-sidebar";

const stepCopy = [
  "All communities have access.",
  "Exposed links appear in amber.",
  "Six links closed.",
  "Review the access matrix.",
  "Review the budget.",
  "Compare plans.",
  "Plan applied.",
  "Review restored access.",
];
type Repair = { before: Statuses; ids: string[]; budget: number };
type NetworkEvent = {
  road: string;
  status: Status;
  time: number;
  source:
    "Exercise replay" | "Scenario overlay" | "Operator override" | "Work order";
};
type Session = {
  scenarioId: string;
  page: string;
  statuses: Statuses;
  severity: number;
  budget: number;
  incidents: Incident[];
  networkEvents: NetworkEvent[];
  demo: number | null;
  optimized: boolean;
  repair: Repair | null;
};
const storageKey = "setu-simulator-v1";
function restore() {
  const params = new URLSearchParams(location.search);
  let saved: Partial<Session> = {};
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (
      data &&
      scenarios.some((s) => s.id === data.scenarioId) &&
      Array.isArray(data.incidents) &&
      Number.isInteger(data.budget) &&
      data.budget >= 0 &&
      data.budget <= 10000 &&
      (data.demo === null ||
        (Number.isInteger(data.demo) && stepNames[data.demo]))
    )
      saved = data;
  } catch {
    /* Private browsing can block storage. */
  }
  const scenarioId =
    scenarios.find((s) => s.id === params.get("scenario"))?.id ??
    saved.scenarioId ??
    "louisiana";
  if (saved.scenarioId !== scenarioId) saved = {};
  const viewParam = params.get("view");
  const page =
    viewParam === "pilot" || viewParam === "about"
      ? "Methodology"
      : (pages.find((p) => p.toLowerCase().split(" ")[0] === viewParam) ??
        (saved.page === "About SETU" ? "Methodology" : saved.page));
  return {
    ...saved,
    scenarioId,
    page: page && pages.includes(page) ? page : "Overview",
  };
}
export default function App() {
  const [rail, setRail] = useState(() => {
    try {
      return (
        (localStorage.getItem(sidebarKey) ??
          (window.innerWidth <= 720 ? "rail" : "expanded")) === "rail"
      );
    } catch {
      return window.innerWidth <= 720;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(sidebarKey, rail ? "rail" : "expanded");
    } catch {
      // Storage can be disabled.
    }
  }, [rail]);
  useEffect(() => {
    if (!window.matchMedia) return;
    const narrow = window.matchMedia("(max-width: 720px)");
    const fit = () => {
      if (narrow.matches) setRail(true);
    };
    narrow.addEventListener("change", fit);
    return () => narrow.removeEventListener("change", fit);
  }, []);
  const [saved] = useState(restore);
  const [repair, setRepair] = useState<Repair | null>(saved.repair ?? null);
  const [scenarioId, setScenarioId] = useState(saved.scenarioId),
    [page, setPage] = useState(saved.page),
    [statuses, setStatuses] = useState<Statuses>(saved.statuses ?? {}),
    [severity, setSeverity] = useState(saved.severity ?? 0),
    [budget, setBudget] = useState(saved.budget ?? 300),
    [selected, setSelected] = useState("r12"),
    [node, setNode] = useState("n2"),
    [destination, setDestination] = useState("n11"),
    [routeOn, setRouteOn] = useState(false),
    [incidents, setIncidents] = useState<Incident[]>(saved.incidents ?? []),
    [networkEvents, setNetworkEvents] = useState<NetworkEvent[]>(
      saved.networkEvents ?? [],
    ),
    [note, setNote] = useState(""),
    [evidence, setEvidence] = useState(""),
    [verification, setVerification] = useState<"unverified" | "corroborated">(
      "unverified",
    ),
    [demo, setDemo] = useState<number | null>(saved.demo ?? null),
    [optimized, setOptimized] = useState(saved.optimized ?? false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const state: Session = {
      scenarioId,
      page,
      statuses,
      severity,
      budget,
      incidents,
      networkEvents,
      demo,
      optimized,
      repair,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      setNotice("Browser storage unavailable · changes may be lost on reload");
    }
    const url = new URL(location.href);
    if (page === "Overview") url.searchParams.delete("view");
    else url.searchParams.set("view", page.toLowerCase().split(" ")[0]);
    if (scenarioId === "louisiana" && page === "Overview")
      url.searchParams.delete("scenario");
    else url.searchParams.set("scenario", scenarioId);
    history.replaceState(null, "", url);
  }, [
    scenarioId,
    page,
    statuses,
    severity,
    budget,
    incidents,
    networkEvents,
    demo,
    optimized,
    repair,
  ]);
  const s = scenarios.find((s) => s.id === scenarioId)!;
  const nepal = s.id === "nepal";
  function money(n: number) {
    const usd = `$${n.toLocaleString("en-US")}k`;
    return nepal ? `NPR ${(n * 0.14).toFixed(2)}M (${usd})` : usd;
  }
  const metrics = useMemo(() => analyze(s, statuses), [s, statuses]);
  const possible = useMemo(() => analyze(s, statuses, true), [s, statuses]);
  const plan = useMemo(
    () => optimize(s, statuses, budget),
    [s, statuses, budget],
  );
  const exposed = exposure(s, severity),
    critical = bottlenecks(s, statuses),
    road = s.roads.find((r) => r.id === selected)!,
    closed = s.roads.filter((r) => statuses[r.id] === "closed"),
    uncertain = s.roads.filter((r) => statuses[r.id] === "uncertain");
  const path = shortestPath(s, statuses, node, destination);
  const impact = useMemo(() => stepState(s, 2).statuses, [s]);
  const impactMetrics = analyze(s, repair?.before ?? impact);
  const [invalid, setInvalid] = useState<string | null>(null);
  const guidedBudget = demo === null ? 300 : (repair?.budget ?? budget);
  const demoPlan = useMemo(
    () => optimize(s, impact, guidedBudget),
    [s, impact, guidedBudget],
  );

  const ranking = useMemo(() => failures(s, statuses), [s, statuses]);
  const intact = useMemo(() => failures(s, {}), [s]);
  const topBridge = ranking.find((r) => r.bridge && r.lost > 0);
  const affected = demoPlan.base.communities
    .filter((n) => !n.hospital || !n.shelter)
    .sort((a, b) => a.population - b.population)[0];
  const recovered = demo !== null && demo >= 6;
  const guidedRepairNames = demoPlan.best.ids
    .map((id) => s.roads.find((r) => r.id === id)!.name)
    .join(" + ");
  function applyNetwork(
    next: Statuses,
    source: NetworkEvent["source"],
    clearHistory = false,
  ) {
    const time = Date.now();
    const events = s.roads.flatMap((r): NetworkEvent[] => {
      const status = next[r.id] ?? "operational";
      const before = clearHistory
        ? "operational"
        : (statuses[r.id] ?? "operational");
      return before === status ? [] : [{ road: r.id, status, source, time }];
    });
    setStatuses(next);
    setNetworkEvents((current) =>
      clearHistory ? events : [...events, ...current],
    );
  }
  function reset() {
    setInvalid(null);
    setNote("");
    setEvidence("");
    setVerification("unverified");
    setRepair(null);
    const v = initialState();
    setStatuses(v.statuses);
    setSeverity(v.severity);
    setBudget(v.budget);
    setIncidents([]);
    setNetworkEvents([]);
    setDemo(null);
    setOptimized(false);
    setNotice("Scenario reset");
    setRouteOn(false);
    setPage("Overview");
  }
  function goStep(step: number) {
    if (step === 0) {
      setSelected("r12");
      setNode("n2");
      setDestination("n11");
      setIncidents([]);
      setNote("");
      setEvidence("");
    }
    setInvalid(null);
    setRepair(
      step >= 6
        ? { before: impact, ids: demoPlan.best.ids, budget: guidedBudget }
        : null,
    );
    const v = stepState(s, step, demoPlan.best.ids);
    applyNetwork(
      v.statuses,
      step >= 6 ? "Work order" : "Exercise replay",
      step < 2,
    );
    setSeverity(v.severity);
    setBudget(guidedBudget - (step >= 6 ? demoPlan.best.cost : 0));
    setDemo(step);
    setOptimized(step === 5);
    setRouteOn(false);
    setPage(
      step === 0 || step === 7
        ? "Overview"
        : step === 1
          ? "Anticipate"
          : step <= 3
            ? "Respond"
            : "Recover",
    );
    setNotice(
      step === 6
        ? `Plan applied · ${demoPlan.best.ids.length} repairs · ${money(demoPlan.best.cost)}`
        : "",
    );
  }
  function updateStatus(state: Status) {
    setInvalid(null);
    setDemo(null);
    setRepair(null);
    applyNetwork({ ...statuses, [selected]: state }, "Operator override");
    setOptimized(false);
    setNotice(`${road.name}: ${state}`);
  }
  function saveIncident() {
    if (!note.trim()) return;
    setIncidents([
      {
        id: Date.now(),
        actor: "Exercise planner",
        road: selected,
        note: note.trim(),
        evidence: evidence.trim() || "No evidence supplied",
        verification,
        status: statuses[selected] ?? "operational",
      },
      ...incidents,
    ]);
    setNote("");
    setEvidence("");
    setNotice("Simulated incident recorded");
  }
  function apply(ids: string[]) {
    const cost = ids.reduce(
      (sum, id) => sum + s.roads.find((r) => r.id === id)!.cost,
      0,
    );
    if (cost > budget) return;
    setDemo(null);
    setRepair({ before: statuses, ids, budget });
    applyNetwork(
      {
        ...statuses,
        ...Object.fromEntries(ids.map((id) => [id, "operational" as const])),
      },
      "Work order",
    );
    setBudget((remaining) => remaining - cost);
    setOptimized(false);
    setNotice(
      `Plan applied · ${ids.length} repair${ids.length === 1 ? "" : "s"} · ${money(cost)}`,
    );
  }
  const [printed, setPrinted] = useState("");
  const [now, setNow] = useState(Date.now);
  const monitoring = useWaterMonitoring(!nepal);
  const usgsFresh = monitoring.snapshot?.data[0]?.time;
  const clock = centralTime.format(now);
  useEffect(() => {
    function prepare() {
      setPrinted(new Date().toLocaleString());
    }
    window.addEventListener("beforeprint", prepare);
    return () => window.removeEventListener("beforeprint", prepare);
  }, []);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        e.defaultPrevented ||
        e.repeat ||
        target?.closest?.("input, textarea, select, [contenteditable=true]")
      )
        return;
      if (
        !e.altKey &&
        !e.ctrlKey &&
        ((!e.metaKey && e.key === "[") ||
          (e.metaKey && e.key.toLowerCase() === "b"))
      ) {
        e.preventDefault();
        setRail((value) => !value);
        return;
      }
      const tag = target?.tagName;
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT"
      )
        return;
      if (e.key >= "1" && e.key <= "5") {
        const next = pages[Number(e.key) - 1];
        if (next) {
          setNotice("");
          setPage(next);
          if (window.innerWidth <= 720) setRail(true);
        }
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        reset();
      } else if (
        e.key === " " &&
        demo !== null &&
        !(e.target as HTMLElement | null)?.closest?.(
          "button, a, [role=button], [contenteditable=true]",
        )
      ) {
        e.preventDefault();
        if (invalid === null && !(demo === 5 && !demoPlan.best.ids.length)) {
          if (demo === 7) reset();
          else goStep(demo + 1);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const result = useMemo(
    () => (repair ? optimize(s, repair.before, repair.budget) : plan),
    [s, repair, plan],
  );
  const ids = repair?.ids ?? plan.best.ids;
  const repairs = s.roads.filter((r) => ids.includes(r.id));
  const cost = repairs.reduce((n, r) => n + r.cost, 0);
  const total = repair?.budget ?? budget;
  async function exportReport() {
    const report = {
      schema: "setu.repairs.v2",
      revision: version,
      actor: "Exercise planner",
      inputs: {
        network: s,
        before: repair?.before ?? statuses,
        unit: "thousands USD",
        seed,
        runs,
      },
      scenario: s.name,
      disclaimer: s.provenance,
      statuses,
      metrics,
      incidents,
      networkEvents,
      budget,
      generatedAt: new Date().toISOString(),
      severity,
      budgetUnit: "thousands USD",
      planningResult: repair ? { ids, cost, metrics } : plan.best,
      planStatus: repair ? "applied" : "proposed",
      originalBudget: total,
      baseline: result.baseline,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(report));
    if (!crypto.subtle) {
      setNotice("Export requires a secure connection");
      return;
    }
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const blob = new Blob([JSON.stringify({ ...report, sha256 }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = "setu-planning-report.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Report download started · JSON export complete");
  }
  return (
    <div
      className="app-shell console-shell"
      data-sidebar={rail ? "rail" : "expanded"}
    >
      <article className="print-report">
        <h1>SETU · {s.name}</h1>
        <p>Exercise report · {printed || new Date().toLocaleString()}</p>
        <h2>{repair ? "Applied repairs" : "Proposed repairs"}</h2>
        <p>
          Access {result.base.coverage}% →{" "}
          {(repair ? metrics : plan.best.metrics).coverage}% ·{" "}
          {(repair ? metrics : plan.best.metrics).served} of 10 communities with
          both services
        </p>
        <p>
          {money(cost)} of {money(total)} · {money(total - cost)} remaining
        </p>
        {repairs.length
          ? repairs.map((r) => (
              <p key={r.id}>
                {r.name} · {money(r.cost)}
              </p>
            ))
          : "No repairs selected"}
        <p>
          Severity-first comparison · +{result.baseline.reconnected} communities
          · {money(result.baseline.cost)} · {result.baseline.metrics.coverage}%
          access
        </p>
        <h2>Assumptions</h2>
        <p>
          {s.provenance} Access requires routes to medical care and shelter.
          Closed and uncertain connections are excluded.{" "}
          {nepal ? "Illustrative conversion of 140 NPR per USD." : ""}
        </p>
        {incidents.map((i) => (
          <p key={i.id}>
            {new Date(i.id).toLocaleString()} · {i.actor} · {i.road} · {i.note}
          </p>
        ))}
      </article>
      <aside className="console-sidebar">
        <div className="console-sidebar-head">
          <button
            className="sidebar-toggle"
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!rail}
            aria-controls="console-views"
            title={rail ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            onClick={() => setRail((value) => !value)}
          >
            <PanelLeft size={17} />
          </button>
          <span className="sidebar-label mono">WORKSPACE</span>
        </div>
        <nav id="console-views" className="console-views" aria-label="Views">
          {pages.map((p, index) => {
            const Icon = viewIcons[index];
            return (
              <button
                key={p}
                className="console-view"
                aria-label={p}
                aria-current={page === p ? "page" : undefined}
                onClick={() => {
                  setNotice("");
                  setPage(p);
                  if (window.innerWidth <= 720) setRail(true);
                }}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="sidebar-label">{p}</span>
                <span className="sidebar-indicator" aria-hidden="true" />
                <span className="rail-tooltip" aria-hidden="true">
                  {p}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>
      {!rail && (
        <button
          className="sidebar-scrim"
          aria-label="Dismiss navigation"
          onClick={() => setRail(true)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <a
            className="brand"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setNotice("");
              setPage("Overview");
            }}
          >
            SETU
          </a>
          <div className="region-seg" role="group" aria-label="Region">
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                aria-pressed={scenarioId === sc.id}
                className={scenarioId === sc.id ? "selected" : ""}
                onClick={() => {
                  setScenarioId(sc.id);
                  setNode("n2");
                  setDestination("n11");
                  setSelected("r12");
                  setPage("Overview");
                  reset();
                }}
              >
                {sc.id === "louisiana" ? "Tangipahoa" : "Melamchi"}
              </button>
            ))}
          </div>
          <div className="top-actions">
            <time className="mono meta console-clock">{clock} CT</time>
            <span className="mono meta">
              USGS{" "}
              {nepal
                ? "—"
                : usgsFresh
                  ? `updated ${centralTime.format(new Date(usgsFresh))} CT${now - Date.parse(usgsFresh) > 7200000 || monitoring.status === "reconnecting" ? " · stale" : ""}`
                  : "—"}
            </span>
            <button className="text-button" onClick={exportReport}>
              Export
            </button>
            <select
              aria-label="Scenario"
              className="sr-only-select"
              value={scenarioId}
              onChange={(e) => {
                setScenarioId(e.target.value);
                setNode("n2");
                setDestination("n11");
                setSelected("r12");
                setPage("Overview");
                reset();
              }}
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>
        </header>
        <div className="status-strip" aria-live="polite">
          <span>
            ACCESS{" "}
            <strong data-metric="Essential-service access">
              {metrics.coverage}%
            </strong>
          </span>
          <span className="sep">·</span>
          <span className="mono">
            {metrics.servedPopulation.toLocaleString()}/
            {metrics.population.toLocaleString()}
          </span>
          <span className="sep">·</span>
          <span>
            <strong data-metric="Communities connected">
              {metrics.served}/{metrics.communities.length}
            </strong>{" "}
            COMMUNITIES
          </span>
          <span className="sep">·</span>
          <span>
            <strong data-metric="Infrastructure disruptions">
              {closed.length}
            </strong>{" "}
            DISRUPTIONS
          </span>
          <span className="sep">·</span>
          <span>
            BUDGET{" "}
            <strong className="mono">
              {nepal ? money(total).split(" (")[0] : `$${total}K`}
            </strong>
          </span>
          <span className="sep">·</span>
          <span>SYNTHETIC EXERCISE</span>
          <span className="status-strip-hidden">
            <span data-metric="Flood-exposed connections">
              {exposed.length}
            </span>
          </span>
        </div>
        <div
          className="scenario-toolbar"
          role="group"
          aria-label="Scenario controls"
        >
          <button
            className="secondary compact"
            hidden={page === "Overview"}
            onClick={() => goStep(0)}
          >
            <Play size={14} fill="currentColor" /> Run simulation
          </button>
          <button
            className="secondary compact"
            aria-label="Reset scenario"
            onClick={reset}
          >
            <RotateCcw size={14} /> Reset
          </button>
        </div>
        <main
          className={page === "Methodology" ? "scroll-main" : "ops-main"}
          onChangeCapture={() => setNotice("")}
          onClickCapture={() => setNotice("")}
        >
          {demo !== null && (
            <section
              className="demo-panel"
              aria-label="Guided disaster simulation"
            >
              <div className="demo-step">
                {String(demo + 1).padStart(2, "0")}
                <span>/ 08</span>
              </div>
              <div className="demo-description">
                <h3>{stepNames[demo]}</h3>
                <p>
                  {nepal && demo === 2
                    ? "Monsoon flooding cuts five valley links."
                    : nepal && demo === 3
                      ? "Check which settlements can reach both services."
                      : demo === 4
                        ? `Budget ${money(guidedBudget)}.`
                        : demo === 5
                          ? `Recommended: ${guidedRepairNames} · ${money(demoPlan.best.cost)}.`
                          : demo === 6
                            ? `Applied ${guidedRepairNames}.`
                            : stepCopy[demo]}
                </p>
                {recovered && (
                  <p>
                    {money(guidedBudget)} budget ·{" "}
                    {money(guidedBudget - demoPlan.best.cost)} unspent.{" "}
                    {closed.length} connections still closed
                    {metrics.served === 10
                      ? "; all communities reconnected."
                      : `. ${10 - metrics.served} communities still lack dual-service access.`}
                  </p>
                )}
                <div className="step-dots">
                  {stepNames.map((name, i) => (
                    <button
                      key={name}
                      aria-label={`Step ${i + 1}: ${name}`}
                      className={
                        i === demo ? "current" : i < demo ? "done" : ""
                      }
                      disabled={
                        (invalid !== null && i >= 5) || (i >= 6 && !recovered)
                      }
                      onClick={() => goStep(i)}
                    />
                  ))}
                </div>
              </div>
              <div className="demo-buttons">
                <button
                  className="secondary"
                  disabled={demo === 0}
                  onClick={() => goStep(demo - 1)}
                >
                  <ChevronLeft size={15} />
                  Previous
                </button>
                {demo !== 5 && (
                  <button
                    className="primary"
                    disabled={invalid !== null}
                    onClick={() => (demo === 7 ? reset() : goStep(demo + 1))}
                  >
                    {demo === 7 ? "Finish & reset" : "Next step"}
                    <ChevronRight size={15} />
                  </button>
                )}
                <button
                  className="icon-button"
                  aria-label="Close guided demo"
                  onClick={() => setDemo(null)}
                >
                  <X size={16} />
                </button>
              </div>
            </section>
          )}
          {notice && (
            <div role="status" className="notice">
              <Check size={14} />
              {notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={13} />
              </button>
            </div>
          )}
          {page === "Methodology" ? (
            <section className="about-panel about-column">
              <h2 className="methodology-title">Methodology</h2>
              <article id="pilot" tabIndex={-1}>
                <h2>Request pilot</h2>
                <table className="pilot-table">
                  <tbody>
                    <tr>
                      <th scope="row">Scope</th>
                      <td>One parish · one flood season</td>
                    </tr>
                    <tr>
                      <th scope="row">Inputs</th>
                      <td>
                        Road and bridge inventory · USGS/NOAA · Census · FEMA
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">Pricing hypothesis</th>
                      <td className="mono">
                        $12k–$20k / 90-day pilot · $30k–$60k / year
                      </td>
                    </tr>
                  </tbody>
                </table>
                <a
                  href="https://github.com/sarseej-shrestha/SETU"
                  target="_blank"
                  rel="noreferrer"
                >
                  SETU repository
                </a>
                <span className="mono muted"> · GitHub</span>
              </article>
              <Appendix />
              <p>
                <a href="/demo?sandbox=public">Operations sandbox</a> ·{" "}
                <a href="/operations">Private operations</a>
              </p>
              <div className="audit-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Capability</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        Spatial exposure, graph access, exact repair search
                      </td>
                      <td>Implemented</td>
                    </tr>
                    <tr>
                      <td>Data provenance</td>
                      <td>{s.provenance}</td>
                    </tr>
                    <tr>
                      <td>Dispatch / navigation / safety certification</td>
                      <td>Out of scope</td>
                    </tr>
                    <tr>
                      <td>Trained flood prediction model</td>
                      <td>Not included</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <>
              <div
                className={`workspace-grid view-${page.toLowerCase()}${page === "Overview" ? " map-dominant" : ""}`}
              >
                <section className="map-section">
                  <div className="section-heading">
                    <div>
                      <h2>{s.subtitle}</h2>
                      <span>
                        <i className="dot mint" /> Shared infrastructure graph{" "}
                        <span className="muted">
                          / {s.nodes.length} nodes · {s.roads.length} links
                        </span>
                      </span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => {
                        setPrinted(new Date().toLocaleString());
                        requestAnimationFrame(() => {
                          window.print();
                          setNotice(
                            "Printable report generated · use Save as PDF in Print",
                          );
                        });
                      }}
                    >
                      Print / PDF
                    </button>
                    <button className="text-button" onClick={exportReport}>
                      Export report <Download size={14} />
                    </button>
                  </div>
                  <NetworkMap
                    scenario={s}
                    statuses={statuses}
                    severity={severity}
                    exposed={exposed}
                    selected={selected}
                    onSelect={(id) => {
                      setSelected(id);
                      if (page === "Overview") setPage("Respond");
                    }}
                    onNode={(id) => {
                      setNode(id);
                      setRouteOn(true);
                      setPage("Respond");
                    }}
                    route={routeOn ? path.roads : []}
                    repairs={repair?.ids}
                    candidates={
                      page === "Recover" && optimized
                        ? plan.best.ids
                        : undefined
                    }
                    critical={critical}
                    priority={ranking
                      .filter((r) => r.bridge && r.lost === topBridge?.lost)
                      .map((r) => r.id)}
                  />
                  <div className="map-footer">
                    <span>
                      <Shield size={14} /> Synthetic planning scenario
                    </span>
                    <span>
                      All network analytics calculated locally{" "}
                      <span className="live-dot" />
                    </span>
                  </div>
                  {page === "Recover" && optimized && (
                    <div className="verification-panel">
                      <h2>Verification</h2>
                      <Analysis
                        s={s}
                        plan={plan}
                        status={statuses}
                        budget={budget}
                        money={money}
                      />
                    </div>
                  )}
                  {page === "Recover" && repair && !optimized && (
                    <div className="verification-panel">
                      <h2>Verification</h2>
                      <Analysis
                        s={s}
                        plan={result}
                        status={repair.before}
                        budget={repair.budget}
                        money={money}
                      />
                    </div>
                  )}
                  {page === "Respond" && (
                    <section className="evidence failures">
                      <h2>Single-link failures · synthetic network</h2>
                      <p>
                        Residents who would lose access to at least one service
                        after a single failure, among those currently able to
                        reach both. Ranked by additional loss now. The intact
                        column starts with every link open.
                      </p>
                      <p>
                        {topBridge
                          ? "Amber rings mark the highest-impact open bridges. " +
                            topBridge.name +
                            " puts " +
                            topBridge.lost.toLocaleString() +
                            " residents at risk."
                          : "No open bridge currently causes additional loss of full service on its own."}
                      </p>
                      <details>
                        <summary>
                          Inspect all {ranking.length} connections
                        </summary>
                        {ranking.map((r) => (
                          <button
                            className="loss"
                            key={r.id}
                            onClick={() => {
                              setSelected(r.id);
                              document
                                .querySelector(".map-frame")
                                ?.scrollIntoView({ block: "center" });
                            }}
                          >
                            {r.name}
                            <span>
                              Intact {intact.find((i) => i.id === r.id)?.lost} ·
                              Now {r.lost}
                            </span>
                          </button>
                        ))}
                      </details>
                    </section>
                  )}
                  {repair && (page === "Overview" || page === "Recover") && (
                    <section className="chart-panel">
                      <div className="section-heading">
                        <div>
                          <h2>Recovery impact</h2>
                          <span>
                            Calculated results · residents with both services
                          </span>
                        </div>
                        <span className="small-badge">CALCULATED</span>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer
                          width="100%"
                          height="100%"
                          initialDimension={{ width: 600, height: 173 }}
                        >
                          <BarChart
                            data={[
                              { name: "Normal", residents: metrics.population },
                              {
                                name: "Disrupted",
                                residents: impactMetrics.servedPopulation,
                              },
                              {
                                name: "After repairs",
                                residents: metrics.servedPopulation,
                              },
                            ]}
                            margin={{ top: 12, right: 20, left: 0, bottom: 0 }}
                          >
                            <CartesianGrid
                              vertical={false}
                              stroke="rgba(255, 255, 255, .06)"
                            />
                            <XAxis
                              dataKey="name"
                              tick={{
                                fill: "var(--text-secondary)",
                                fontSize: 11,
                                fontFamily: "var(--mono)",
                              }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{
                                fill: "var(--text-secondary)",
                                fontSize: 11,
                                fontFamily: "var(--mono)",
                              }}
                              axisLine={false}
                              tickLine={false}
                              width={45}
                            />
                            <Tooltip
                              contentStyle={{
                                background: "var(--surface)",
                                border: "1px solid var(--border)",
                                color: "var(--text-primary)",
                              }}
                            />
                            <Bar
                              dataKey="residents"
                              fill="var(--accent)"
                              radius={0}
                              isAnimationActive={false}
                              maxBarSize={80}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                  )}
                </section>
                {page === "Respond" && (
                  <section
                    className="respond-data"
                    aria-label="Community access"
                  >
                    <PanelTitle
                      icon={<MapPinned size={17} />}
                      title="Isolated communities"
                    />
                    {metrics.communities.filter(
                      (n) => !n.hospital || !n.shelter,
                    ).length === 0 ? (
                      <div className="empty-state">None isolated</div>
                    ) : (
                      <table className="compact-table">
                        <tbody>
                          {metrics.communities
                            .filter((n) => !n.hospital || !n.shelter)
                            .map((n) => (
                              <tr
                                key={n.id}
                                onClick={() => {
                                  setNode(n.id);
                                  setRouteOn(true);
                                }}
                              >
                                <td>{n.name}</td>
                                <td className="mono">
                                  {n.population.toLocaleString()}
                                </td>
                                <td>
                                  {!n.hospital && !n.shelter
                                    ? "Neither"
                                    : !n.hospital
                                      ? "No medical"
                                      : "No shelter"}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    )}
                    <div className="access-table">
                      <div className="section-heading">
                        <div>
                          <h2>Community access matrix</h2>
                          <span>
                            Exercise network · recalculated on status changes
                          </span>
                        </div>
                      </div>
                      <table className="access-matrix-table">
                        <thead>
                          <tr>
                            <th>Community</th>
                            <th>Residents</th>
                            <th>Medical</th>
                            <th>Shelter</th>
                          </tr>
                        </thead>
                        <tbody>
                          {metrics.communities.map((n) => (
                            <tr
                              key={n.id}
                              onClick={() => {
                                setNode(n.id);
                                setRouteOn(true);
                              }}
                            >
                              <td>
                                <button
                                  className="community-button"
                                  onClick={() => {
                                    setNode(n.id);
                                    setRouteOn(true);
                                  }}
                                >
                                  {n.name}
                                </button>
                              </td>
                              <td>{n.population.toLocaleString()}</td>
                              <td
                                className={
                                  n.hospital ? "mint-text" : "coral-text"
                                }
                              >
                                {n.hospital ? "Connected" : "No access"}
                              </td>
                              <td
                                className={
                                  n.shelter ? "mint-text" : "coral-text"
                                }
                              >
                                {n.shelter ? "Connected" : "No access"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
                <aside className="insights-panel">
                  {page === "Overview" && (
                    <>
                      <PanelTitle
                        icon={<Activity size={17} />}
                        title="Scenario"
                        tag="DEFINITION"
                      />
                      <dl className="scenario-list">
                        <dt>Network</dt>
                        <dd>{s.subtitle}</dd>
                        <dt>Nodes / links</dt>
                        <dd className="mono">
                          {s.nodes.length} / {s.roads.length}
                        </dd>
                        <dt>Exercise closures</dt>
                        <dd className="mono">{s.disruptions.length}</dd>
                        <dt>Budget</dt>
                        <dd className="mono">{money(total)}</dd>
                        <dt>Source</dt>
                        <dd>{s.provenance}</dd>
                      </dl>
                      <div className="divider" />
                      <PanelTitle
                        icon={<MapPinned size={17} />}
                        title="Isolated"
                      />
                      {metrics.communities.filter(
                        (n) => !n.hospital || !n.shelter,
                      ).length === 0 ? (
                        <div className="empty-state">None isolated</div>
                      ) : (
                        <table className="compact-table">
                          <tbody>
                            {metrics.communities
                              .filter((n) => !n.hospital || !n.shelter)
                              .map((n) => (
                                <tr key={n.id}>
                                  <td>{n.name}</td>
                                  <td className="mono">
                                    {n.population.toLocaleString()}
                                  </td>
                                  <td>
                                    {!n.hospital && !n.shelter
                                      ? "Neither"
                                      : !n.hospital
                                        ? "No medical"
                                        : "No shelter"}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      )}
                      <button
                        className="primary full"
                        onClick={() => goStep(0)}
                      >
                        <Play size={14} fill="currentColor" /> Run simulation
                      </button>
                    </>
                  )}
                  {page === "Anticipate" && (
                    <>
                      {!nepal ? (
                        <Gauges monitoring={monitoring} now={now} />
                      ) : (
                        <div className="empty-state">
                          Melamchi monitoring · no connected stations
                        </div>
                      )}
                      <section className="scenario-overlay">
                        <PanelTitle
                          icon={<Waves size={17} />}
                          title="Scenario overlay"
                          tag="SIMULATED"
                        />
                        <div className="control-label">
                          <label htmlFor="severity">Stage</label>
                          <strong className="mono">{severity}%</strong>
                        </div>
                        <div className="gauge-track">
                          <input
                            id="severity"
                            type="range"
                            min="0"
                            max="100"
                            value={severity}
                            disabled={demo !== null}
                            onChange={(e) =>
                              setSeverity(Number(e.target.value))
                            }
                          />
                          <div className="gauge-ticks" aria-hidden>
                            <span style={{ left: "0%" }}>0</span>
                            <span style={{ left: "65%" }}>65 · guided</span>
                            <span style={{ left: "100%" }}>100</span>
                          </div>
                        </div>
                        <div className="mini-stats">
                          <div>
                            <strong className="mono">{exposed.length}</strong>
                            <span>Exposed links</span>
                          </div>
                          <div>
                            <strong className="mono">
                              {
                                exposed.filter(
                                  (id) =>
                                    s.roads.find((r) => r.id === id)?.bridge,
                                ).length
                              }
                            </strong>
                            <span>Exposed bridges</span>
                          </div>
                        </div>
                        <p className="panel-note mono muted">
                          Manual closes {exposed.length} exposed links at{" "}
                          {severity}% · guided uses {s.disruptions.length} fixed
                          disruptions · totals may differ.
                        </p>
                        <button
                          className="secondary full"
                          disabled={demo !== null}
                          title={
                            demo !== null
                              ? "Close guided simulation to apply custom severity."
                              : undefined
                          }
                          onClick={() => {
                            applyNetwork(
                              Object.fromEntries(
                                exposed.map((id) => [id, "closed" as const]),
                              ),
                              "Scenario overlay",
                            );
                            setRepair(null);
                            setPage("Respond");
                            setOptimized(false);
                          }}
                        >
                          Apply simulated impact
                        </button>
                      </section>
                      <div className="divider" />
                      <PanelTitle
                        icon={<Activity size={17} />}
                        title="Criticality"
                      />
                      <div className="criticality-list">
                        {ranking.slice(0, 8).map((r) => (
                          <button
                            key={r.id}
                            className="loss"
                            onClick={() => setSelected(r.id)}
                          >
                            {r.name}
                            <span className="mono">{r.lost}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {page === "Respond" && (
                    <>
                      <section
                        className="incident-feed"
                        aria-label="Incident feed"
                      >
                        <PanelTitle
                          icon={<Radio size={17} />}
                          title="Incident feed"
                          tag="SIMULATED"
                        />
                        <div className="feed-clock mono">
                          <time>{clock} CT</time>
                          <span>{networkEvents.length} updates</span>
                        </div>
                        {networkEvents.length ? (
                          <ul className="incident-timeline">
                            {networkEvents.map((event, index) => (
                              <li key={`${event.road}/${event.time}/${index}`}>
                                <button onClick={() => setSelected(event.road)}>
                                  <time
                                    dateTime={new Date(
                                      event.time,
                                    ).toISOString()}
                                    className="mono"
                                  >
                                    {centralTime.format(event.time)}
                                  </time>
                                  <span>
                                    {s.roads.find((r) => r.id === event.road)
                                      ?.name ?? event.road}
                                  </span>
                                  <strong
                                    className={
                                      event.status === "closed"
                                        ? "coral-text"
                                        : event.status === "uncertain"
                                          ? "amber-text"
                                          : "mint-text"
                                    }
                                  >
                                    {event.status}
                                  </strong>
                                </button>
                                <div className="mono meta">
                                  SIMULATED · {event.source} ·{" "}
                                  {event.status === "uncertain"
                                    ? "Uncertain"
                                    : "Confirmed in exercise"}
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="empty-state">No exercise updates</div>
                        )}
                      </section>
                      <div className="divider" />
                      <PanelTitle
                        icon={<Bridge size={17} />}
                        title="Inspector"
                      />
                      <span className="small-badge">
                        {road.bridge ? "BRIDGE" : "ROAD CONNECTION"} ·{" "}
                        {road.id.toUpperCase()}
                      </span>
                      <h3 className="inspector-name">{road.name}</h3>
                      <select
                        className="full select-field"
                        aria-label="Select infrastructure"
                        value={selected}
                        onChange={(e) => setSelected(e.target.value)}
                      >
                        {s.roads.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <details className="override-panel">
                        <summary>Override connection</summary>
                        <div className="status-options">
                          {(
                            ["operational", "uncertain", "closed"] as Status[]
                          ).map((state) => (
                            <button
                              key={state}
                              aria-pressed={
                                (statuses[selected] ?? "operational") === state
                              }
                              className={
                                (statuses[selected] ?? "operational") === state
                                  ? `selected ${state}`
                                  : ""
                              }
                              onClick={() => updateStatus(state)}
                            >
                              {state}
                            </button>
                          ))}
                        </div>
                      </details>
                      <Stat
                        label="Estimated repair cost"
                        value={money(road.cost)}
                      />
                      <Stat
                        label="Simulated damage score"
                        value={`${road.damage}/100`}
                      />
                      <Stat
                        label="Travel weight"
                        value={`${road.minutes} min`}
                      />
                      <Stat
                        label="Operational bottleneck"
                        value={critical.includes(road.id) ? "Yes" : "No"}
                      />
                      <p className="panel-note">
                        Uncertain links are excluded from confirmed access.
                        Optimistic service coverage if all uncertain links open:{" "}
                        {possible.coverage}%.
                      </p>
                      <div className="divider" />
                      <PanelTitle
                        icon={<MapPinned size={17} />}
                        title="Alternative route explorer"
                      />
                      <label className="field-label" htmlFor="origin">
                        Origin
                      </label>
                      <select
                        id="origin"
                        className="full select-field"
                        value={node}
                        onChange={(e) => setNode(e.target.value)}
                      >
                        {s.nodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                      <label className="field-label" htmlFor="destination">
                        Essential facility
                      </label>
                      <select
                        id="destination"
                        className="full select-field"
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                      >
                        {s.nodes
                          .filter((n) => n.kind !== "community")
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.name}
                            </option>
                          ))}
                      </select>
                      <button
                        className="secondary full"
                        onClick={() => setRouteOn(!routeOn)}
                      >
                        {routeOn ? "Hide route" : "Calculate route"}{" "}
                        <MapPinned size={15} />
                      </button>
                      {routeOn && (
                        <p className="route-result">
                          {node === destination
                            ? "Already at the selected facility · 0 min, no travel needed."
                            : Number.isFinite(path.minutes)
                              ? `${path.minutes} simulated min · ${path.roads.length} links highlighted`
                              : "No confirmed route. Closed or uncertain links prevent access in this scenario."}
                        </p>
                      )}
                      <div className="divider" />
                      <details className="override-panel">
                        <summary>Record field report</summary>
                        <PanelTitle
                          icon={<Radio size={17} />}
                          title="Field report"
                          tag="SIMULATED"
                        />
                        <label className="field-label" htmlFor="incident">
                          Incident description
                        </label>
                        <textarea
                          id="incident"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="e.g. Simulated deck inundation"
                        />
                        <label className="field-label" htmlFor="evidence">
                          Evidence / source note
                        </label>
                        <input
                          id="evidence"
                          className="text-input"
                          value={evidence}
                          onChange={(e) => setEvidence(e.target.value)}
                          placeholder="Exercise observer note or reference"
                        />
                        <select
                          aria-label="Verification status"
                          className="full select-field"
                          value={verification}
                          onChange={(e) =>
                            setVerification(
                              e.target.value as typeof verification,
                            )
                          }
                        >
                          <option value="unverified">
                            Unverified exercise report
                          </option>
                          <option value="corroborated">
                            Corroborated in exercise
                          </option>
                        </select>
                        <button
                          className="secondary full"
                          disabled={!note.trim()}
                          onClick={saveIncident}
                        >
                          Record incident
                        </button>
                      </details>
                      {incidents.map((i) => (
                        <article className="incident" key={i.id}>
                          <strong>
                            {s.roads.find((r) => r.id === i.road)!.name}
                          </strong>
                          <p>{i.note}</p>
                          <small>
                            <time dateTime={new Date(i.id).toISOString()}>
                              {centralTime.format(i.id)} CT
                            </time>{" "}
                            · SIMULATED · {i.actor}
                            <br />
                            {i.verification} · {i.status}
                            <br />
                            {i.evidence}
                          </small>
                        </article>
                      ))}
                    </>
                  )}
                  {page === "Recover" && (
                    <>
                      <PanelTitle
                        icon={<Wrench size={17} />}
                        title="Restoration planner"
                        tag="EXACT SEARCH"
                      />
                      <p className="panel-note">
                        {repair
                          ? `${money(budget)} unspent · ${metrics.coverage}% access`
                          : "Confirmed access and repair budgets"}
                      </p>
                      <label className="field-label" htmlFor="budget">
                        Planning budget ($1,000)
                      </label>
                      <div className="budget-input">
                        <span>$</span>
                        <input
                          id="budget"
                          type="number"
                          min="0"
                          max="10000"
                          required
                          aria-invalid={invalid !== null}
                          value={invalid ?? total}
                          readOnly={demo !== null && demo >= 5}
                          onChange={(e) => {
                            if (!e.target.validity.valid) {
                              setInvalid(e.target.value);
                            } else {
                              setInvalid(null);
                              setRepair(null);
                              setBudget(e.target.valueAsNumber);
                            }
                            setOptimized(false);
                          }}
                        />
                        <span>k USD</span>
                      </div>
                      {invalid !== null && (
                        <p role="alert" style={{ color: "var(--danger)" }}>
                          Enter a whole number from 0 to 10,000. Budget remains{" "}
                          {money(budget)}.
                        </p>
                      )}
                      <div className="budget-presets">
                        {[150, 300, 500].map((n) => (
                          <button
                            disabled={demo !== null && demo >= 5}
                            className={total === n ? "selected" : ""}
                            key={n}
                            onClick={() => {
                              setInvalid(null);
                              setRepair(null);
                              setBudget(n);
                              setOptimized(false);
                            }}
                          >
                            {money(n)}
                          </button>
                        ))}
                      </div>
                      <button
                        className="primary full"
                        disabled={
                          invalid !== null ||
                          recovered ||
                          !closed.length ||
                          metrics.coverage === 100
                        }
                        onClick={() => setOptimized(true)}
                      >
                        Optimize restoration
                      </button>
                      {metrics.coverage === 100 && (
                        <div className="empty-state">
                          Full access · optimization idle
                        </div>
                      )}
                      {repair && !optimized && (
                        <section className="optimization-result work-order">
                          <div className="result-header">
                            WORK ORDER · APPLIED
                          </div>
                          <table className="work-order-table">
                            <tbody>
                              {repairs.map((r) => (
                                <tr key={r.id}>
                                  <td>{r.name}</td>
                                  <td className="mono cost">{money(r.cost)}</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr>
                                <td>Total</td>
                                <td className="mono cost">{money(cost)}</td>
                              </tr>
                              <tr>
                                <td>Unspent</td>
                                <td className="mono cost">{money(budget)}</td>
                              </tr>
                            </tfoot>
                          </table>
                        </section>
                      )}
                      {optimized && (
                        <div className="optimization-result work-order">
                          <div className="result-header">WORK ORDER</div>
                          <h3>Restore {plan.best.reconnected} communities</h3>
                          <p className="mono meta">
                            +
                            {(
                              plan.best.metrics.servedPopulation -
                              plan.base.servedPopulation
                            ).toLocaleString()}{" "}
                            residents · marginal gain
                          </p>
                          {plan.best.ids.length === 0 ? (
                            <div className="empty-state">
                              No affordable repair improves access.
                            </div>
                          ) : (
                            <table className="work-order-table">
                              <tbody>
                                {plan.best.ids.map((id, i) => {
                                  const r = s.roads.find((x) => x.id === id)!;
                                  return (
                                    <tr className="repair-row" key={id}>
                                      <td>
                                        <span className="mono muted">
                                          {i + 1}
                                        </span>{" "}
                                        <strong>{r.name}</strong>
                                      </td>
                                      <td className="mono cost">
                                        {money(r.cost)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot>
                                <tr>
                                  <td>Total</td>
                                  <td className="mono cost">
                                    {money(plan.best.cost)}
                                  </td>
                                </tr>
                                <tr>
                                  <td>Unspent</td>
                                  <td className="mono cost">
                                    {money(budget - plan.best.cost)}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          )}
                          {
                            <button
                              className="primary full"
                              disabled={
                                invalid !== null || !plan.best.ids.length
                              }
                              onClick={() =>
                                demo === 5 ? goStep(6) : apply(plan.best.ids)
                              }
                            >
                              Apply recommended plan
                            </button>
                          }
                          <p className="panel-note">
                            {plan.evaluated} affordable subsets evaluated.
                          </p>
                          <div className="comparison">
                            <h4>SETU vs severity-first</h4>
                            {[
                              ["SETU plan", plan.best],
                              ["Severity-first", plan.baseline],
                            ].map(([label, p]) => {
                              const result = p as typeof plan.best;
                              return (
                                <div key={String(label)}>
                                  <div>
                                    <span>{String(label)}</span>
                                    <strong>
                                      +{result.reconnected} communities
                                    </strong>
                                  </div>
                                  <small>
                                    {money(result.cost)} · {result.ids.length}{" "}
                                    {result.ids.length === 1
                                      ? "repair"
                                      : "repairs"}{" "}
                                    · {result.metrics.coverage}% access
                                  </small>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div className="divider" />
                      <PanelTitle
                        icon={<Bridge size={17} />}
                        title="Candidates"
                        tag={`${closed.length} CLOSED`}
                      />
                      {closed.length === 0 ? (
                        <div className="empty-state">
                          No closed connections.
                        </div>
                      ) : (
                        plan.candidates.map((r) => (
                          <div className="candidate" key={r.id}>
                            <div>
                              <strong>{r.name}</strong>
                              <span>
                                {money(r.cost)} · damage {r.damage}/100
                              </span>
                              <small>
                                Standalone gain: {r.reconnected} communities
                              </small>
                            </div>
                            <button
                              className="secondary compact"
                              aria-label={`Apply repair ${r.name}`}
                              disabled={
                                (demo !== null && demo >= 5) ||
                                invalid !== null ||
                                r.cost > budget
                              }
                              onClick={() => apply([r.id])}
                            >
                              Repair
                            </button>
                          </div>
                        ))
                      )}
                    </>
                  )}
                </aside>
              </div>
            </>
          )}
          {page === "Methodology" && (
            <footer className="app-footer">
              <span>SETU</span>
              <span>
                Illustrative planning data · USGS gauges are observational
              </span>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}
function PanelTitle({
  icon,
  title,
  tag,
}: {
  icon: React.ReactNode;
  title: string;
  tag?: string;
}) {
  return (
    <div className="panel-title">
      <h3>
        {icon}
        {title}
      </h3>
      {tag && <span>{tag}</span>}
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
