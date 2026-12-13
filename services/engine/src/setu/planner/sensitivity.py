"""Descriptive, one-at-a-time exercise comparisons on the exact submitted snapshot."""

from dataclasses import replace

from .policies import solve

DIMENSIONS = ("travel", "inspection", "demand", "capacity")


def perturbed(case, dimension, percent):
    def scale(n):
        return (n * percent + 99) // 100

    if dimension == "travel":
        return replace(
            case,
            menu=replace(
                case.menu,
                graph={
                    k: replace(e, seconds=scale(e.seconds))
                    for k, e in case.menu.graph.items()
                },
            ),
        )
    if dimension == "inspection":
        return replace(
            case,
            menu=replace(
                case.menu,
                actions=tuple(
                    replace(a, duration_s=scale(a.duration_s))
                    if a.kind == "inspect"
                    else a
                    for a in case.menu.actions
                ),
            ),
        )
    if dimension not in ("demand", "capacity"):
        raise ValueError("unknown sensitivity dimension")
    return replace(
        case,
        services=tuple(
            replace(s, people=scale(s.people))
            if dimension == "demand"
            else replace(s, throughput_ml_h=scale(s.throughput_ml_h))
            for s in case.services
        ),
    )


def recommendation(result):
    if not result.alternatives:
        return {"status": result.status, "policy": None}
    p = result.alternatives[0]

    def commands(cs):
        return [
            f"{c.crew} {c.action}" + (f" ({c.load_ml} mL)" if c.load_ml else "")
            for c in cs
        ]

    return {
        "status": result.status,
        "policy": {
            "initial": commands(p.initial),
            "branches": {o: commands(cs) for o, cs in p.branches},
        },
        "worlds": [
            {
                "world": w,
                "observation": o,
                "loss": str(s.loss_people_hours),
                "coverage": str(s.coverage),
                "cost": s.cost,
            }
            for w, o, s in p.metrics
        ],
    }


def compare(case, default, objective="water.v1"):
    def bounded(c, obj):
        return recommendation(solve(c, objective=obj, max_policies=250, timeout_s=0.2))

    nominal = recommendation(default)
    return {
        "objective": objective,
        "nominal": {
            key: nominal if key == objective else bounded(case, key)
            for key in ("water.v1", "water.leximax.v2")
        },
        "variations": [
            {
                "dimension": d,
                "percent": pct,
                **bounded(perturbed(case, d, pct), objective),
            }
            for d in DIMENSIONS
            for pct in (75, 125)
        ],
    }
