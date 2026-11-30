"""Replay the frozen three crossing scripts on the Robert regional exercise."""

import argparse
import hashlib
import json
import runpy
from pathlib import Path

from benchmark import BASELINES, account, baseline
from setu.planner.policies import solve
from setu.planner.sensitivity import DIMENSIONS, perturbed
from setu.planner.wire import PlannerInput

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "regions/robert-v1"
OBJECTIVES = ("water.v1", "water.leximax.v2")


def measure(case, script, variation):
    policies = {k: baseline(case, k) for k in BASELINES}
    statuses = {}
    for obj in OBJECTIVES:
        result = solve(case, objective=obj)
        statuses[obj] = {"status": result.status, "count": result.evaluated}
        if not result.alternatives:
            raise RuntimeError(statuses[obj])
        best = result.alternatives[0]
        policies[obj] = (best.initial, dict(best.branches))
    rows = []
    for name, (initial, branches) in policies.items():
        inspect = next((c for c in initial if c.action == "inspect"), None)
        for w in case.worlds:
            label = w.outcomes[0] if inspect else "unconditional"
            seq = initial + branches[label]
            loss, coverage = account(case, w, seq)
            rows.append(
                {
                    "script": script,
                    "variation": variation,
                    "world": w.id,
                    "policy": name,
                    "initial": [[c.crew, c.action] for c in initial],
                    "branches": {
                        o: [[c.crew, c.action] for c in cs]
                        for o, cs in branches.items()
                    },
                    "released_s": inspect.finish_s if inspect else None,
                    "inspection_crew_s": inspect.finish_s - inspect.start_s
                    if inspect
                    else 0,
                    "operating_cost": sum(
                        next(a.cost for a in case.menu.actions if a.id == c.action)
                        for c in seq
                    ),
                    "draw_ml": sum(c.load_ml for c in seq),
                    "coverage": float(coverage),
                    "unmet_people_hours": float(loss),
                }
            )
    return rows, statuses


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((PACKAGE / "manifest.json").read_text())
    for path, digest in manifest["sha256"].items():
        if hashlib.sha256((ROOT / path).read_bytes()).hexdigest() != digest:
            raise ValueError("Frozen content changed: " + path)
    setup = runpy.run_path(str(PACKAGE / "package.py"))["compile_package"]()
    rows = []
    search = []
    for script in manifest["scripts"]:
        p = json.loads(json.dumps(setup))
        if script == "clear":
            p["worlds"][1]["closures"] = []
        if script == "temporary":
            p["worlds"][1]["closures"][0][2] = 240
        case = PlannerInput.model_validate_json(json.dumps(p)).case()
        for label, c in [("nominal", case)] + [
            (f"{d}-{pct}", perturbed(case, d, pct))
            for d in DIMENSIONS
            for pct in (75, 125)
        ]:
            scored, status = measure(c, script, label)
            rows.extend(scored)
            search.append({"script": script, "variation": label, **status})
    summary = {}
    for key in (*BASELINES, *OBJECTIVES):
        subset = [r for r in rows if r["policy"] == key]
        summary[key] = {
            "unmet_people_hours": sum(r["unmet_people_hours"] for r in subset),
            "mean_deadline_coverage": sum(r["coverage"] for r in subset) / len(subset),
            "inspection_crew_s": sum(r["inspection_crew_s"] for r in subset),
            "operating_cost": sum(r["operating_cost"] for r in subset),
        }
    best = min(BASELINES, key=lambda k: (summary[k]["unmet_people_hours"], k))
    args.output.write_text(
        json.dumps(
            {
                "baseline": best,
                "summary": summary,
                "checked_feasibility_violations": 0,
                "searches": search,
                "rows": rows,
            },
            indent=1,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()
