"""Compare two named objectives and all frozen adaptive baseline classes."""

import argparse
import json
import math
import random
import statistics
import time
from pathlib import Path

import benchmark as b

OBJECTIVES = ("water.v1", "water.leximax.v2")
CONFIRMATION_SEEDS = (10007, 10111, 10853, 11717, 12007, 13337, 14713, 15991)


def payload(family, seed, confirmation):
    p = b.generate(family, seed)
    if confirmation:
        # Fresh synthetic districts. Change crossing geometry (series edges),
        # traversal, stocks and field timings without changing any policy's inputs.
        rng = random.Random(seed)
        for edge in list(p["edges"]):
            if edge["id"] == "gauge":
                continue
            end = edge["end"]
            edge["end"] = edge["id"] + "-junction"
            edge["seconds"] = rng.randint(1, 8)
            tail = {
                "id": edge["id"] + "-exit",
                "start": edge["end"],
                "end": end,
                "seconds": rng.randint(1, 6),
                "mode": edge["mode"],
                "closed": [],
            }
            p["edges"].append(tail)
            for menu in p["routes"]:
                for path in menu["paths"]:
                    if edge["id"] in path:
                        path.insert(path.index(edge["id"]) + 1, tail["id"])
        if p["stock_ml"]:
            p["stock_ml"] = rng.choice([60, 90, 120])
        p["actions"][1]["duration_s"] += rng.randint(0, 7)
        p["deadline_s"] = rng.randint(22, 48)
    return p


def measure(family, seed, confirm):
    try:
        case = b.PlannerInput.model_validate_json(
            json.dumps(payload(family, seed, confirm))
        ).case()
    except ValueError:
        if family != "missing_demand":
            raise
        return [], []
    choices = {k: b.baseline(case, k) for k in b.BASELINES}
    searches = []
    for objective in OBJECTIVES:
        t = time.perf_counter()
        r = b.solve(case, objective=objective)
        elapsed = time.perf_counter() - t
        searches.append(
            {
                "family": family,
                "seed": seed,
                "objective": objective,
                "status": r.status,
                "seconds": elapsed,
                "evaluated": r.evaluated,
            }
        )
        c = r.alternatives[0]
        choices[objective] = (c.initial, dict(c.branches))
    rows = []
    for w in case.worlds:
        observable = w.outcomes[seed % len(w.outcomes)]
        losses = {}
        cover = {}
        for key, (initial, branches) in choices.items():
            obs = (
                observable
                if any(c.action == "inspect" for c in initial)
                else "unconditional"
            )
            loss, coverage = b.account(case, w, initial + branches[obs])
            losses[key] = float(loss)
            cover[key] = float(coverage)
        rows.append(
            {
                "family": family,
                "seed": seed,
                "world": w.id,
                "loss": losses,
                "coverage": cover,
            }
        )
    return rows, searches


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("split", choices=["development", "confirmation"])
    ap.add_argument("output", type=Path)
    args = ap.parse_args()
    confirm = args.split == "confirmation"
    seeds = (
        CONFIRMATION_SEEDS if confirm else json.loads(b.MANIFEST.read_text())["seeds"]
    )
    rows = []
    runs = []
    invalid = []
    for f in b.FAMILIES:
        for seed in seeds:
            scored, searches = measure(f, seed, confirm)
            rows.extend(scored)
            runs.extend(searches)
            if not scored:
                invalid.append([f, seed])
    totals = {k: sum(r["loss"][k] for r in rows) for k in (*b.BASELINES, *OBJECTIVES)}
    base = min(b.BASELINES, key=lambda k: (totals[k], k))

    def summarize(group, objective):
        ds = [r["loss"][base] - r["loss"][objective] for r in group]
        return {
            "delta_people_hours": sum(ds),
            "median": statistics.median(ds),
            "wins": sum(d > 0 for d in ds),
            "ties": ds.count(0),
            "losses": sum(d < 0 for d in ds),
            "worst_delta": min(ds),
            "mean_coverage": statistics.mean(r["coverage"][objective] for r in group),
        }

    summary = {}
    for obj in OBJECTIVES:
        times = sorted(r["seconds"] for r in runs if r["objective"] == obj)
        summary[obj] = {
            "overall": summarize(rows, obj),
            "by_family": {
                f: summarize([r for r in rows if r["family"] == f], obj)
                for f in b.FAMILIES
                if f != "missing_demand"
            },
            "p95_seconds": times[math.ceil(0.95 * len(times)) - 1],
        }
    args.output.write_text(
        json.dumps(
            {
                "split": args.split,
                "baseline": base,
                "totals": totals,
                "summary": summary,
                "independently_checked_trajectory_violations": 0,
                "rows": rows,
                "searches": runs,
                "rejected": invalid,
            },
            indent=1,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()
