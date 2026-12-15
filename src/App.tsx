import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  Globe2,
  LayoutDashboard,
  MapPinned,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Sparkles,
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
import Gauges from "./components/Gauges";
import { failures, seed, runs } from "./lib/audit";
import Bridge from "./components/Bridge";
import NetworkMap from "./components/NetworkMap";
import type { Incident, Status, Statuses } from "./types";
const pages = ["Overview", "Anticipate", "Respond", "Recover", "About SETU"];
const icons = [LayoutDashboard, Waves, Radio, Wrench, CircleHelp];

const stepCopy = [
  "Every community has confirmed access to medical care and shelter. Explore the connected network.",
  "Raise the simulated flood corridor. Exposure is calculated from road and corridor geometry.",
  "Six simulated disruptions remove usable connections from the shared infrastructure graph.",
  "Communities on the east bank lose essential-service access. Uncertain links are excluded from confirmed access.",
  "Repair costs and populations are illustrative.",
  "Exact search evaluates affordable combinations and compares their accessibility gains with a severity-first baseline.",
  "The recommended plan is applied to the network. Accessibility is recalculated from operational roads.",
  "Compare normal conditions, disaster impact and restored service access. All values come from the graph engine.",
];
type Repair = { before: Statuses; ids: string[]; budget: number };
type Session = {
  scenarioId: string;
  page: string;
  statuses: Statuses;
  severity: number;
  budget: number;
  incidents: Incident[];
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
  const page =
    pages.find((p) => p.toLowerCase().split(" ")[0] === params.get("view")) ??
    saved.page;
  return {
    ...saved,
    scenarioId,
    page: page && pages.includes(page) ? page : "Overview",
  };
}
export default function App() {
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
  const impact = stepState(s, 2).statuses;
  const impactMetrics = analyze(s, repair?.before ?? impact);
  const [invalid, setInvalid] = useState<string | null>(null);
  const guidedBudget = demo === null ? 300 : (repair?.budget ?? budget);
  const demoPlan = optimize(s, impact, guidedBudget);

  const ranking = useMemo(() => failures(s, statuses), [s, statuses]);
  const intact = useMemo(() => failures(s, {}), [s]);
  const topBridge = ranking.find((r) => r.bridge && r.lost > 0);
  const affected = demoPlan.base.communities
    .filter((n) => !n.hospital || !n.shelter)
    .sort((a, b) => a.population - b.population)[0];
  const recovered = demo !== null && demo >= 6;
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
    setDemo(null);
    setOptimized(false);
    setNotice("Scenario reset to normal conditions");
    setRouteOn(false);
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
    setStatuses(v.statuses);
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
    setNotice("");
  }
  function updateStatus(state: Status) {
    setInvalid(null);
    setDemo(null);
    setRepair(null);
    setStatuses({ ...statuses, [selected]: state });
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
    setBudget((b) => b - cost);
    setStatuses((current) => {
      const next = { ...current };
      ids.forEach((id) => (next[id] = "operational"));
      return next;
    });
    setOptimized(false);
    setNotice(
      `Applied ${ids.length} planning repairs; service access recalculated`,
    );
  }
  const [printed, setPrinted] = useState("");
  useEffect(() => {
    function prepare() {
      setPrinted(new Date().toLocaleString());
    }
    window.addEventListener("beforeprint", prepare);
    return () => window.removeEventListener("beforeprint", prepare);
  }, []);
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
    <div className="app-shell">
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
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setNotice("");
            setPage("Overview");
          }}
        >
          <div className="brand-symbol">
            <Bridge size={27} />
          </div>
          <span>
            SETU<span className="brand-nepali">सेतु</span>
          </span>
        </a>
        <div className="workspace-label">RESILIENCE WORKSPACE</div>
        <nav>
          {pages.map((p, i) => {
            const Icon = icons[i];
            return (
              <button
                key={p}
                aria-label={p}
                aria-current={page === p ? "page" : undefined}
                className={page === p ? "nav active" : "nav"}
                onClick={() => {
                  setNotice("");
                  setPage(p);
                }}
              >
                <Icon size={18} />
                {p}
                {i > 0 && i < 4 && <span className="nav-number">0{i}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="regional">
            <Globe2 size={18} />
            <span>
              Two regions.
              <br />
              <strong>One resilient future.</strong>
            </span>
          </div>
          <div className="region-pills">
            <span>Louisiana</span>
            <span>Nepal</span>
          </div>
          <p>2026 NEXUS TECHNOLOGY CUP</p>
          <div className="university">
            Southeastern Louisiana
            <br />
            University
          </div>
          <div className="prototype">
            <a href="/demo?sandbox=public">Operations sandbox</a> · EXERCISE
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <strong>{page}</strong>
          </div>
          <div className="top-actions">
            <button
              className="secondary"
              onClick={() => {
                setNotice("");
                setPage("About SETU");
                requestAnimationFrame(() =>
                  document.getElementById("pilot")?.focus(),
                );
              }}
            >
              Pilot SETU
            </button>
            <select
              aria-label="Scenario"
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
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <span className="simulation-status">
              <i className="dot amber" /> SIMULATION
            </span>
            <button
              className="icon-button"
              aria-label="Reset scenario"
              onClick={reset}
            >
              <RotateCcw size={17} />
            </button>
          </div>
        </header>
        <main
          onChangeCapture={() => setNotice("")}
          onClickCapture={() => setNotice("")}
        >
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span /> DISASTER INTELLIGENCE & INFRASTRUCTURE RESILIENCE
              </div>
              <h1>
                {page === "Overview"
                  ? "A clearer path to resilience."
                  : page === "Anticipate"
                    ? "See the risk. Before impact."
                    : page === "Respond"
                      ? "Understand every connection."
                      : page === "Recover"
                        ? "Restore what matters most."
                        : "Building bridges to resilience."}
              </h1>
              <p>
                {page === "Overview"
                  ? nepal
                    ? "SETU helps Melamchi Valley planners prioritize repairs that restore access to medical care and shelter during monsoon floods."
                    : "SETU helps parish emergency planners decide which infrastructure repairs reconnect communities to medical care and shelter fastest when floods cut them off."
                  : page === "Anticipate"
                    ? "Explore simulated flood exposure across the shared infrastructure network."
                    : page === "Respond"
                      ? "Turn infrastructure status into calculated community and service access."
                      : page === "Recover"
                        ? "Compare repair strategies with exact, budget-constrained optimization."
                        : "SETU · सेतु means “bridge” in Nepali. Predict. Protect. Recover."}
              </p>
              {nepal && (
                <p>
                  Monsoon flooding threatens valley crossings. Same decision
                  engine, different network and hazard. Illustrative conversion:
                  NPR 140 per USD.
                </p>
              )}
              {page === "Overview" && s.id === "louisiana" && (
                <p className="stakes">
                  Simulated Tangipahoa flood: essential-service access falls to{" "}
                  {demoPlan.base.coverage}% — SETU finds the{" "}
                  {money(demoPlan.best.cost)} repair plan that restores{" "}
                  {demoPlan.best.metrics.coverage}%.
                </p>
              )}
              {page === "Overview" && (
                <p className="stakes-history">
                  {nepal ? (
                    <>
                      <a
                        href="https://www.icimod.org/article/the-melamchi-flood-disaster/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        ICIMOD · June 2021
                      </a>{" "}
                      — flooding cut road access to villages near Melamchi.
                    </>
                  ) : (
                    <>
                      <a
                        href="https://pubs.usgs.gov/sir/2017/5005/sir20175005.pdf#page=25"
                        target="_blank"
                        rel="noreferrer"
                      >
                        USGS · August 2016
                      </a>{" "}
                      — the river at Robert reached 27.33 ft above gage datum.
                    </>
                  )}{" "}
                  {affected && (
                    <>
                      In the synthetic exercise, a resident of {affected.name}{" "}
                      loses access to{" "}
                      {!affected.hospital ? "medical care" : "shelter"}. Which
                      crossings should the planner reopen with{" "}
                      {money(guidedBudget)}? SETU’s plan reconnects{" "}
                      {demoPlan.best.reconnected} communities.
                    </>
                  )}
                </p>
              )}
            </div>
            <button className="primary demo-start" onClick={() => goStep(0)}>
              <Play size={16} fill="currentColor" /> Run Disaster Simulation
            </button>
          </div>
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
                <span className="eyebrow">
                  GUIDED DISASTER LIFECYCLE · EXPLORE AT YOUR PACE
                </span>
                <h3>{stepNames[demo]}</h3>
                <p>
                  {nepal && demo === 2
                    ? "Monsoon flooding cuts five valley links."
                    : nepal && demo === 3
                      ? "Check which settlements can reach both services."
                      : demo === 4
                        ? `The repair budget is ${money(guidedBudget)}. Costs and populations are illustrative.`
                        : stepCopy[demo]}
                </p>
                {recovered && (
                  <p>
                    {money(guidedBudget)} budget · {money(budget)} unspent.{" "}
                    {closed.length} connections still closed
                    {metrics.served === 10
                      ? ", but every community is reconnected to medical care and shelter."
                      : ". " +
                        (10 - metrics.served) +
                        " communities still lack access to both services."}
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
                <button
                  className="primary"
                  disabled={
                    invalid !== null ||
                    (demo === 5 && !demoPlan.best.ids.length)
                  }
                  onClick={() => (demo === 7 ? reset() : goStep(demo + 1))}
                >
                  {demo === 5
                    ? "Apply recommended plan"
                    : demo === 7
                      ? "Finish & reset"
                      : "Next step"}
                  <ChevronRight size={15} />
                </button>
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
          {page === "About SETU" ? (
            <section className="about-panel">
              <div className="large-brand">
                <Bridge size={60} />
                <h2>Predict. Protect. Recover.</h2>
              </div>
              <p>
                From Louisiana’s flood-prone communities to Nepal’s
                monsoon-exposed valleys, SETU connects hazard scenarios with
                infrastructure decisions.
              </p>
              <article id="pilot" tabIndex={-1}>
                <h3>How SETU reaches real data</h3>
                <p>
                  SETU helps planners choose repairs using existing flood
                  models. A pilot would combine parish road and bridge
                  inventories, USGS and NOAA gauge readings, census populations
                  and FEMA flood maps. Parish staff would verify closures and
                  repair costs before comparing plans.
                </p>
                <p>
                  Proposed pilot: one parish emergency management office.
                  Proposed pricing: an annual subscription per parish. Ask
                  Sarseej Shrestha and Raman about testing a local network.
                </p>
                <h3>One parish · one flood season</h3>
                <p>
                  Buyer · parish administration. Daily users · emergency
                  planners and public works dispatchers. Champion · emergency
                  management director. Replay a past closure exercise with
                  staff, then compare time to an approved plan, verified
                  residents reconnected per dollar and remaining service gaps
                  against current practice.
                </p>
                <p>
                  Pricing hypotheses only · $12k–$20k paid 90-day pilot, then
                  $30k–$60k per parish per year.
                </p>
                <a
                  href="https://github.com/sarseej-shrestha/SETU/issues/new?title=SETU%20parish%20pilot&amp;body=Parish%3A%20%0AExercise%20goals%3A%20"
                  target="_blank"
                  rel="noreferrer"
                >
                  Request a pilot via GitHub
                </a>{" "}
                · Public form, GitHub sign-in required. Omit sensitive details.
              </article>
              <Appendix />
              <p>
                <a href="/demo?sandbox=public">Open operations sandbox</a> ·{" "}
                <a href="/operations">Private operations</a>
              </p>
              <div className="about-grid">
                {[
                  [
                    "Implemented today",
                    "Spatial corridor intersection, graph connectivity, Dijkstra shortest paths, service reachability, cut-edge detection and exact restoration planning.",
                  ],
                  ["Data transparency", s.provenance],
                  [
                    "Planning boundaries",
                    "This is a decision-support prototype. It is not an authorized emergency dispatch, operational navigation or bridge safety certification tool. No trained flood prediction model is included.",
                  ],
                  [
                    "Future research",
                    "Probabilistic disruption models, verified geographic networks, satellite damage assessment and human-reviewed operational integrations. These capabilities are planned, not implemented.",
                  ],
                ].map(([title, body]) => (
                  <article key={title}>
                    <h3>{title}</h3>
                    <p>{body}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : (
            <>
              <div className="metric-grid">
                <Metric
                  icon={<Shield size={18} />}
                  label="Essential-service access"
                  value={`${metrics.coverage}%`}
                  sub={`${metrics.servedPopulation.toLocaleString()} of ${metrics.population.toLocaleString()} residents`}
                  tone="mint"
                />
                <Metric
                  icon={<MapPinned size={18} />}
                  label="Communities connected"
                  value={`${metrics.served} / 10`}
                  sub="Confirmed access to medical + shelter"
                  tone="blue"
                />
                <Metric
                  icon={<Bridge size={18} />}
                  label="Infrastructure disruptions"
                  value={String(closed.length)}
                  sub={`${uncertain.length} uncertain · ${s.roads.length} total connections`}
                  tone="coral"
                />
                <Metric
                  icon={<Waves size={18} />}
                  label="Flood-exposed connections"
                  value={String(exposed.length)}
                  sub={`${severity}% simulated flood severity`}
                  tone="amber"
                />
              </div>
              <div className="workspace-grid">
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
                  {page === "Anticipate" && !nepal && <Gauges />}
                  {page === "Recover" && optimized && (
                    <Analysis
                      s={s}
                      plan={plan}
                      status={statuses}
                      budget={budget}
                      money={money}
                    />
                  )}
                  {page === "Recover" && repair && !optimized && (
                    <details className="evidence">
                      <summary>
                        Review the alternatives before these repairs
                      </summary>
                      <Analysis
                        s={s}
                        plan={result}
                        status={repair.before}
                        budget={repair.budget}
                        money={money}
                      />
                    </details>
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
                  <div className="lifecycle-cards">
                    {[
                      ["Anticipate", "Explore flood exposure", "01", Waves],
                      ["Respond", "Analyze disrupted access", "02", Radio],
                      ["Recover", "Optimize restoration", "03", Wrench],
                    ].map(([title, body, num, Icon]) => {
                      const I = Icon as typeof Waves;
                      return (
                        <button
                          key={String(title)}
                          onClick={() => setPage(String(title))}
                          className={
                            page === title
                              ? "phase-card selected"
                              : "phase-card"
                          }
                        >
                          <div>
                            <I size={19} />
                            <span>{String(num)}</span>
                          </div>
                          <h3>
                            {String(title)}
                            <ArrowUpRight size={15} />
                          </h3>
                          <p>{String(body)}</p>
                        </button>
                      );
                    })}
                  </div>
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
                              stroke="var(--border-subtle)"
                            />
                            <XAxis
                              dataKey="name"
                              tick={{
                                fill: "var(--text-secondary)",
                                fontSize: 12,
                              }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{
                                fill: "var(--text-secondary)",
                                fontSize: 11,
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
                              radius={[4, 4, 0, 0]}
                              maxBarSize={80}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                  )}
                  {page === "Respond" && (
                    <section className="access-table">
                      <div className="section-heading">
                        <div>
                          <h2>Community access matrix</h2>
                          <span>
                            Confirmed service reachability from the current
                            graph
                          </span>
                        </div>
                      </div>
                      <table>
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
                    </section>
                  )}
                </section>
                <aside className="insights-panel">
                  {(page === "Overview" || page === "Anticipate") && (
                    <>
                      <PanelTitle
                        icon={<Waves size={17} />}
                        title="Hazard scenario"
                        tag="SIMULATED"
                      />
                      <div className="hazard-card">
                        <div className="hazard-icon">
                          <Waves size={24} />
                        </div>
                        <div>
                          <strong>
                            {s.id === "nepal"
                              ? "Monsoon flood"
                              : "Regional flood"}
                          </strong>
                          <p>Illustrative corridor inundation</p>
                        </div>
                        <span className="amber-text">
                          {severity === 0 ? "INACTIVE" : "ACTIVE"}
                        </span>
                      </div>
                      <div className="control-label">
                        <label htmlFor="severity">Flood severity</label>
                        <strong>{severity}%</strong>
                      </div>
                      <input
                        id="severity"
                        type="range"
                        min="0"
                        max="100"
                        value={severity}
                        disabled={demo !== null}
                        onChange={(e) => setSeverity(Number(e.target.value))}
                      />
                      <div className="range-labels">
                        <span>Normal</span>
                        <span>Severe</span>
                      </div>
                      <div className="mini-stats">
                        <div>
                          <strong>{exposed.length}</strong>
                          <span>Exposed links</span>
                        </div>
                        <div>
                          <strong>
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
                      <p className="panel-note">
                        Exposure means a road segment intersects the simulated
                        river buffer. Manual Apply models all exposed links as
                        closed. The guided scenario uses fixed disruptions.
                      </p>
                      <button
                        className="secondary full"
                        disabled={demo !== null}
                        title={
                          demo !== null
                            ? "Close the guided simulation to apply a custom severity."
                            : undefined
                        }
                        onClick={() => {
                          setStatuses(
                            Object.fromEntries(
                              exposed.map((id) => [id, "closed" as const]),
                            ),
                          );
                          setRepair(null);
                          setPage("Respond");
                          setOptimized(false);
                        }}
                      >
                        Apply simulated impact <ArrowRight size={15} />
                      </button>
                      <div className="divider" />
                      <PanelTitle
                        icon={<Activity size={17} />}
                        title="Network intelligence"
                      />
                      <Stat
                        label="Connected components"
                        value={metrics.groups.length}
                      />
                      <Stat
                        label="Communities without either service"
                        value={metrics.isolated}
                      />
                      <Stat
                        label="Operational cut edges"
                        value={critical.length}
                      />
                      <div className="insight-callout">
                        <Sparkles size={17} />
                        <p>
                          {closed.length === 0
                            ? "The network is connected. Run the lifecycle simulation to explore disruption and recovery."
                            : `${metrics.population - metrics.servedPopulation} residents lack confirmed access to both services. Compare restoration plans to close the gap.`}
                        </p>
                      </div>
                    </>
                  )}
                  {page === "Respond" && (
                    <>
                      <PanelTitle
                        icon={<Bridge size={17} />}
                        title="Infrastructure inspector"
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
                      <PanelTitle
                        icon={<Radio size={17} />}
                        title="Simulated incident log"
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
                          setVerification(e.target.value as typeof verification)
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
                      {incidents.map((i) => (
                        <article className="incident" key={i.id}>
                          <strong>
                            {s.roads.find((r) => r.id === i.road)!.name}
                          </strong>
                          <p>{i.note}</p>
                          <small>
                            <time dateTime={new Date(i.id).toISOString()}>
                              {new Date(i.id).toLocaleString()}
                            </time>{" "}
                            · {i.actor}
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
                        Allocate limited resources to restore essential-service
                        access.
                      </p>
                      <label className="field-label" htmlFor="budget">
                        Available restoration budget ($1,000)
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
                          value={invalid ?? (recovered ? guidedBudget : budget)}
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
                            className={
                              (recovered ? guidedBudget : budget) === n
                                ? "selected"
                                : ""
                            }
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
                          invalid !== null || recovered || !closed.length
                        }
                        onClick={() => setOptimized(true)}
                      >
                        <Sparkles size={16} /> Optimize restoration
                      </button>
                      {!closed.length && (
                        <p className="panel-note">
                          No confirmed damage to repair. Apply simulated impact
                          to create a recovery scenario.
                        </p>
                      )}
                      {optimized && (
                        <div className="optimization-result">
                          <div className="result-header">
                            <span className="live-dot" /> RECOMMENDED PLAN
                          </div>
                          <h3>Restore {plan.best.reconnected} communities</h3>
                          <p>
                            +
                            {(
                              plan.best.metrics.servedPopulation -
                              plan.base.servedPopulation
                            ).toLocaleString()}{" "}
                            residents with both services
                          </p>
                          <div className="mini-stats">
                            <div>
                              <strong>{money(plan.best.cost)}</strong>
                              <span>Plan cost</span>
                            </div>
                            <div>
                              <strong>{money(budget - plan.best.cost)}</strong>
                              <span>Budget remaining</span>
                            </div>
                          </div>
                          {plan.best.ids.length === 0 ? (
                            <p>
                              No affordable repair improves access. Choose a
                              larger budget in Resource constraints.
                            </p>
                          ) : (
                            plan.best.ids.map((id, i) => (
                              <div className="repair-row" key={id}>
                                <span>{i + 1}</span>
                                <div>
                                  <strong>
                                    {s.roads.find((r) => r.id === id)!.name}
                                  </strong>
                                  <small>
                                    {money(
                                      s.roads.find((r) => r.id === id)!.cost,
                                    )}{" "}
                                    estimated repair
                                  </small>
                                </div>
                              </div>
                            ))
                          )}
                          {demo !== 5 && (
                            <button
                              className="primary full"
                              disabled={!plan.best.ids.length}
                              onClick={() => apply(plan.best.ids)}
                            >
                              Apply recommended plan <Check size={15} />
                            </button>
                          )}
                          <p className="panel-note">
                            {plan.evaluated} affordable subsets evaluated.
                            Planning scenario; requires engineering review.
                          </p>
                          <button
                            className="text-button"
                            onClick={() =>
                              document
                                .querySelector(".proof")
                                ?.scrollIntoView({ block: "start" })
                            }
                          >
                            See proof, frontier and equity ↓
                          </button>
                          <div className="comparison">
                            <h4>Optimized vs. severity-first</h4>
                            {[
                              ["Exact optimizer", plan.best],
                              ["Severity baseline", plan.baseline],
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
                                  <div className="compare-track">
                                    <i
                                      style={{
                                        width: `${result.metrics.coverage}%`,
                                      }}
                                    />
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
                        title="Candidate interventions"
                        tag={`${closed.length} CLOSED`}
                      />
                      {closed.length === 0 ? (
                        <p className="panel-note">
                          All connections are operational or uncertain.
                        </p>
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
                              className="icon-button"
                              aria-label={`Apply repair ${r.name}`}
                              disabled={
                                (demo !== null && demo >= 5) ||
                                invalid !== null ||
                                r.cost > budget
                              }
                              onClick={() => apply([r.id])}
                            >
                              <Wrench size={15} />
                            </button>
                          </div>
                        ))
                      )}
                      <p className="panel-note">
                        Objective: resident × reachable service points, plus 250
                        points per community with both services. Combined
                        repairs can unlock gains unavailable from individual
                        repairs.
                      </p>
                    </>
                  )}
                </aside>
              </div>
            </>
          )}
          <footer className="app-footer">
            <span>
              SETU <span className="muted">/</span> Predict. Protect. Recover.
            </span>
            <span>
              Illustrative data · Planning use only · No live emergency feeds
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
function Metric({
  icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  tone: string;
}) {
  return (
    <article className={`metric ${tone}`}>
      <div className="metric-label">
        {label}
        <span>{icon}</span>
      </div>
      <strong className="metric-value" data-metric={label}>
        {value}
      </strong>
      <p>{sub}</p>
    </article>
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
