"""Trace frozen exercise decisions using the archived evaluator and planner."""

import itertools
import json
from dataclasses import asdict
from fractions import Fraction
from pathlib import Path
from unittest.mock import patch

import benchmark as b
import setu.planner.policies as planner


def commands(seq):
    return [asdict(c) for c in seq]


def inventory(case, seq):
    actions = {a.id: a for a in case.menu.actions}
    trace = []
    for s in case.services:
        points = {0, case.menu.horizon_s}
        for lo, hi in s.reachable:
            points.update((lo, hi))
        deliveries = {}
        for c in seq:
            if c.load_ml and actions[c.action].target == s.origin:
                deliveries[c.finish_s] = deliveries.get(c.finish_s, 0) + c.load_ml
        times = sorted(points | deliveries.keys())
        stock = Fraction(s.initial_ml)
        for lo, hi in itertools.pairwise(times):
            stock += deliveries.get(lo, 0)
            rate = (
                min(s.people * s.rate_ml_h, s.throughput_ml_h)
                if any(a <= lo < b for a, b in s.reachable)
                else 0
            )
            draw = min(stock, Fraction(rate * (hi - lo), 3600))
            trace.append(
                {
                    "origin": s.origin,
                    "interval": [lo, hi],
                    "stock_ml": stock,
                    "depletion_s": lo + stock * 3600 / rate
                    if rate and stock and draw == stock
                    else None,
                    "unmet_people_hours": Fraction(s.people * (hi - lo), 3600)
                    - draw / s.rate_ml_h,
                }
            )
            stock -= draw
    return trace


def trace(row):
    p = b.generate(row["family"], row["seed"])
    case = b.PlannerInput.model_validate_json(json.dumps(p)).case()
    candidates = []
    original = planner.Candidate

    def capture(*args):
        c = original(*args)
        candidates.append(c)
        return c

    with patch.object(planner, "Candidate", capture):
        result = planner.solve(case)
    best = result.alternatives[0]
    initial, branches = b.baseline(case, "broad_inspection")
    baseline = next(
        c for c in candidates if c.initial == initial and dict(c.branches) == branches
    )
    world = next(w for w in case.worlds if w.id == row["world"])

    def detail(c):
        inspect = next((i for i in c.initial if i.action == "inspect"), None)
        label = (
            world.outcomes[row["seed"] % len(world.outcomes)]
            if inspect
            else "unconditional"
        )
        seq = c.initial + dict(c.branches)[label]
        realized = b.account(case, world, seq)
        assert (realized[0], realized[1]) == next(
            (s.loss_people_hours, s.coverage)
            for w, o, s in c.metrics
            if w == world.id and o == label
        )
        return {
            "candidate": candidates.index(c),
            "observation_at_s": inspect.finish_s if inspect else None,
            "observed": label,
            "service": inventory(case, seq),
            "realized_loss": realized[0],
            "realized_coverage": realized[1],
        }

    return {
        "family": row["family"],
        "seed": row["seed"],
        "realized_world": world.id,
        "visible_input": p,
        "selected": detail(best),
        "baseline": detail(baseline),
        "search": result.status,
        "candidates": [
            {
                "initial": commands(c.initial),
                "branches": {o: commands(cs) for o, cs in c.branches},
                "metrics": [(w, o, asdict(s)) for w, o, s in c.metrics],
                "rank": c.rank,
            }
            for c in candidates
        ],
    }


if __name__ == "__main__":
    import sys

    rows = json.loads(Path(sys.argv[1]).read_text())["rows"]
    delta = lambda r: (
        r["loss_people_hours"]["joint"] - r["loss_people_hours"]["broad_inspection"]
    )
    selected = [r for r in rows if delta(r) > 0]
    selected += [
        next(r for r in rows if r["family"] == f and sign * delta(r) > 0)
        for f, sign in [("parallel_inspection", -1), ("mid_traversal_closure", -1)]
    ]
    selected += [
        next(r for r in rows if delta(r) == 0 and r["family"] == f)
        for f in ("committed_crew", "inconclusive")
    ]
    print(json.dumps([trace(r) for r in selected], default=str, indent=1))
