"""Maximum crew, action, epoch, route-menu and horizon counts on a synthetic sector."""

import json
import time
from pathlib import Path

from setu.planner.wire import run


def workload():
    root = Path(__file__).resolve().parents[1]
    p = json.loads((root / "tests/fixtures/reference/parallel-access.json").read_text())
    p["horizon_s"] = 43200
    p["deadline_s"] = 21600
    p["stock_ml"] = 360
    p["services"][0]["reachable"] = [[0, 43200]]
    for i in range(4):
        p["actions"].append(dict(p["actions"][0], id=f"delivery-{i}", duration_s=i + 2))
    first = p["routes"][0]
    for i in range(7):
        e = dict(p["edges"][0], id=f"detour-{i}", seconds=6 + i)
        p["edges"].append(e)
        first["paths"].append([e["id"]])
    p["access_groups"] = [["tank"], ["alternate"], ["detour-0"]]
    p["worlds"] = [
        {
            "id": str(i),
            "closures": [
                [group[0], 0, 60]
                for bit, group in enumerate(p["access_groups"])
                if (1 << bit) & i
            ],
            "outcomes": [str(i % 3), "inconclusive"],
        }
        for i in range(8)
    ]
    return p


if __name__ == "__main__":
    p = workload()
    samples = []
    for trial in range(5):
        t = time.perf_counter()
        r = run(json.dumps(p))
        elapsed = time.perf_counter() - t
        assert r["status"] in ("feasible_incomplete", "complete_within_declared_space")
        samples.append(
            {
                "trial": trial,
                "seconds": elapsed,
                "evaluated": r["evaluated"],
                "status": r["status"],
            }
        )
    print(
        json.dumps(
            {
                "scope": "Synthetic maximum declared planner dimensions; five in-process calls. The four-second time budget permits feasible incomplete results.",
                "samples": samples,
                "p95_seconds": max(s["seconds"] for s in samples),
            },
            indent=2,
        )
    )
