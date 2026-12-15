import { useState, useEffect, useRef } from "react";
import { limit } from "../lib/audit";
const repo = "https://github.com/sarseej-shrestha/SETU";
export const version = import.meta.env.VITE_REVISION || "local build";
export default function Appendix() {
  const [times, setTimes] = useState<
      { size: number; elapsed: number; evaluated: number }[]
    >([]),
    [state, setState] = useState("");
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  function run() {
    setState("Running…");
    setTimes([]);
    try {
      const w = new Worker(
        new URL("../lib/benchmark.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = w;
      w.onmessage = ({ data }) => {
        setTimes((t) => [...t, data]);
        if (data.size === 5000) {
          setState("Complete");
          w.terminate();
        }
      };
      w.onerror = () => {
        setState("Benchmark unavailable");
        w.terminate();
      };
      w.postMessage("start");
    } catch {
      setState("Benchmark unavailable");
    }
  }
  return (
    <section className="evidence">
      <h2>Measure the exact solver</h2>
      <p>
        Generated chains of 100, 1,000 and 5,000 nodes. Three equally priced
        closures, all affordable. One timed optimizer call per size in a worker,
        excluding graph generation. Timings vary by device.
      </p>
      <button
        className="secondary"
        disabled={state === "Running…"}
        onClick={run}
      >
        Run benchmark
      </button>{" "}
      <span role="status">{state}</span>
      {times.length > 0 ? (
        <div className="audit-scroll">
          <table>
            <thead>
              <tr>
                <th>Nodes</th>
                <th>Elapsed</th>
                <th>Subsets evaluated</th>
              </tr>
            </thead>
            <tbody>
              {times.map((t) => (
                <tr key={t.size}>
                  <td>{t.size.toLocaleString()}</td>
                  <td className="mono">{t.elapsed.toFixed(2)} ms</td>
                  <td className="mono">{t.evaluated.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p>
        With k closures the worst case is 2ᵏ subsets. The frontier stops at{" "}
        {limit} candidates. The optimizer itself has no hard cutoff and prunes
        over-budget branches only. These runs measure node growth, not large
        candidate sets.
      </p>
      <p>
        Proposed scaling path · prune provably irrelevant candidates, then use
        branch-and-bound or integer programming. If time expires, compare a
        feasible greedy score to a valid upper bound and disclose the remaining
        gap. These fallbacks are not implemented.
      </p>
      <h2>Evidence pack · {version.slice(0, 10)}</h2>
      <p>
        Graph tests cover reachability and exact search. Scenario tests cover
        budget and approval. Analysis tests check dominance, uncertainty and
        gauge validation. Browser checks exercise the public flow and offline
        reload.
      </p>
      <p>
        <a
          href={
            repo +
            "/actions/workflows/verify.yml?branch=release%2Fdecember-2026"
          }
          target="_blank"
          rel="noreferrer"
        >
          Release verification logs
        </a>{" "}
        ·{" "}
        <a
          href={repo + "/commit/ba357ef705bc127b03bfd92c89469ed88c637825"}
          target="_blank"
          rel="noreferrer"
        >
          Rollback ba357ef
        </a>
      </p>
      <div className="audit-scroll">
        <table>
          <thead>
            <tr>
              <th>Field</th>
              <th>Source</th>
              <th>Cadence</th>
              <th>Validation</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Stage / flow</td>
              <td>USGS · real</td>
              <td>On Anticipate open or refresh</td>
              <td>Site, units, time, stale flag</td>
            </tr>
            <tr>
              <td>Links / status</td>
              <td>Synthetic · parish inventory proposed</td>
              <td>Scenario edit</td>
              <td>Graph endpoints, status</td>
            </tr>
            <tr>
              <td>Residents</td>
              <td>Synthetic · census proposed</td>
              <td>Scenario version</td>
              <td>Population totals</td>
            </tr>
            <tr>
              <td>Costs / budget</td>
              <td>Synthetic · engineering estimates proposed</td>
              <td>Plan edit</td>
              <td>Nonnegative budget, subset sum</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        JSON exports include exercise actor, revision, UTC timestamp, synthetic
        inputs and a SHA-256 checksum of the compact JSON without the checksum
        field. This checks integrity only. Live gauges are excluded from
        decisions.
      </p>
    </section>
  );
}
