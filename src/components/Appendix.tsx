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
      <h2>Solver benchmark</h2>
      <p>
        Synthetic chains · 100 / 1,000 / 5,000 nodes · three affordable
        closures. Worker timing excludes graph generation.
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
        Worst case · 2ᵏ subsets for k closures. Frontier display limit · {limit}{" "}
        candidates.
      </p>
      <h2>Evidence pack · {version.slice(0, 10)}</h2>
      <table>
        <tbody>
          <tr>
            <th scope="row">Coverage</th>
            <td>Reachability · exact search · budget · approval</td>
          </tr>
          <tr>
            <th scope="row">Analysis</th>
            <td>Dominance · uncertainty · gauge validation</td>
          </tr>
          <tr>
            <th scope="row">Browser</th>
            <td>Guided scenarios · offline reload · export</td>
          </tr>
        </tbody>
      </table>
      <p>
        <a
          href={repo + "/actions/workflows/verify.yml"}
          target="_blank"
          rel="noreferrer"
        >
          Release verification logs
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
              <td>Five-minute polling · on refresh</td>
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
        Export provenance · actor, Git revision, UTC time, exercise inputs and
        SHA-256. Live observations are separate from the exercise network.
      </p>
    </section>
  );
}
