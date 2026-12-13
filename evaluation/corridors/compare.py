"""Enumerate one-driver/one-observer policies independently of command_sets."""

import argparse
import json
import statistics
from fractions import Fraction as F
from itertools import product
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import benchmark as b
from design import CONFIRM, DEV, FAMILIES, scenario
from setu.planner.verify import verify_commands


def rank(metrics, floor, objective):
    coverage = min(m[1] for outcomes in metrics for m in outcomes)
    tails = sorted((max(m[0] for m in group) for group in metrics), reverse=True)
    return (
        coverage < floor,
        -coverage if coverage < floor else 0,
        tails[0],
        *(tails[1:] if objective == "water.leximax.v2" else []),
        max(m[2] for group in metrics for m in group),
    )


def exact(case, objective):
    # Both crews start at the depot. Only the driver can serve and only the
    # observer can inspect. As in production, commands take the earliest safe
    # traversal in the declared route menu. This is exhaustive for this design.
    m = case.menu
    driver = m.crews[0]
    approach, cross = (m.graph[k].seconds for k in ("approach", "cross"))
    service, inspection = m.actions
    site = case.services[0]
    release = approach + inspection.duration_s
    sizes = [0] + [
        s
        for s in (service.load_ml, *service.alternate_loads_ml)
        if s <= min(driver.payload_ml, m.stock_ml)
    ]

    def outcome(group, start, size, inspect):
        at = max(driver.available_s, start) + approach
        end = (
            max(
                [at]
                + [
                    hi
                    for w in group
                    for _, lo, hi in w.closures
                    if lo < at + cross and at < hi
                ]
            )
            + cross
            + service.duration_s
        )
        if size and end > m.horizon_s:
            return None
        flow = min(site.people * site.rate_ml_h, site.throughput_ml_h)
        available = F(size * 3600, flow)
        seconds = min(available, max(0, m.horizon_s - end))
        loss = F(site.people * m.horizon_s, 3600) - F(
            flow * seconds, site.rate_ml_h * 3600
        )
        cover = (
            F(flow, site.rate_ml_h * site.people)
            if size and end <= case.deadline_s < end + available
            else 0
        )
        return loss, cover, service.cost * bool(size) + inspection.cost * inspect

    ranks = []
    for size in sizes:
        value = outcome(case.worlds, 0, size, False)
        if value is not None:
            ranks.append(rank([[value]] * len(case.worlds), case.floor, objective))
    if release <= m.horizon_s:
        groups = {
            o: [w for w in case.worlds if o in w.outcomes]
            for w in case.worlds
            for o in w.outcomes
        }
        menus = [
            [
                x
                for size in sizes
                if (x := outcome(group, release, size, True)) is not None
            ]
            for group in groups.values()
        ]
        for combo in product(*menus):
            by_label = dict(zip(groups, combo))
            ranks.append(
                rank(
                    [[by_label[o] for o in w.outcomes] for w in case.worlds],
                    case.floor,
                    objective,
                )
            )
        for size in sizes:
            value = outcome(case.worlds, 0, size, True)
            if value is not None:
                ranks.append(rank([[value]] * len(case.worlds), case.floor, objective))
    return min(ranks)


def measure(family, seed):
    data = scenario(family, seed)
    old = b.PlannerInput.model_validate_json(json.dumps(data)).case()
    data["actions"][0]["alternate_loads_ml"] = [450]
    case = b.PlannerInput.model_validate_json(json.dumps(data)).case()
    policies = {k: b.baseline(case, k) for k in b.BASELINES}
    scores = {}
    gaps = {}
    for objective in ("water.v1", "water.leximax.v2"):
        for typ, c in (("whole", old), ("packs", case)):
            result = b.solve(c, objective=objective)
            assert result.status == "complete_within_declared_space"
            pol = result.alternatives[0]
            policies[typ + objective] = (pol.initial, dict(pol.branches))
            if typ == "packs":
                reference = exact(case, objective)
                gaps[objective] = pol.rank[: len(reference)] != reference
    for k, (initial, branches) in policies.items():
        checked = []
        for world in case.worlds:
            labels = (
                world.outcomes
                if any(c.action == "inspect" for c in initial)
                else ["unconditional"]
            )
            row = []
            for label in labels:
                cmds = initial + tuple(branches[label])
                verify_commands(
                    case.menu,
                    world,
                    cmds,
                    initial_count=len(initial),
                    epoch_s=next(
                        (c.finish_s for c in initial if c.action == "inspect"), 0
                    ),
                )
                row.append(b.account(case, world, cmds)[0])
            checked.append(statistics.mean(row))
        scores[k] = float(statistics.mean(checked))
    return dict(
        family=family, seed=seed, loss_people_hours=scores, exact_rank_mismatch=gaps
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("split", choices=["development", "confirmation"])
    ap.add_argument("output", type=Path)
    args = ap.parse_args()
    rows = [
        measure(f, s)
        for f in FAMILIES
        for s in (DEV if args.split == "development" else CONFIRM)
    ]

    def total(k):
        return sum(r["loss_people_hours"][k] for r in rows)

    best = min(b.BASELINES, key=lambda k: (total(k), k))

    def paired(rows, a, b):
        ds = [r["loss_people_hours"][b] - r["loss_people_hours"][a] for r in rows]
        return dict(
            net_saved_people_hours=sum(ds),
            median=statistics.median(ds),
            wins=sum(x > 0 for x in ds),
            ties=ds.count(0),
            losses=sum(x < 0 for x in ds),
            worst=min(ds),
        )

    summary = {}
    for obj in ("water.v1", "water.leximax.v2"):
        a = "packs" + obj
        summary[obj] = dict(
            whole=paired(rows, a, "whole" + obj),
            adaptive=paired(rows, a, best),
            families={
                f: paired([r for r in rows if r["family"] == f], a, best)
                for f in FAMILIES
            },
            mean_delta_by_seed={
                s: paired([r for r in rows if r["seed"] == s], a, best)[
                    "net_saved_people_hours"
                ]
                / len(FAMILIES)
                for s in sorted({r["seed"] for r in rows})
            },
        )
    args.output.write_text(
        json.dumps(
            dict(
                split=args.split,
                baseline=best,
                totals={k: total(k) for k in rows[0]["loss_people_hours"]},
                summary=summary,
                rows=rows,
                checked_violations=0,
            ),
            indent=2,
        )
        + "\n"
    )
    print(
        "requests",
        len(rows),
        "exact objective mismatches",
        sum(sum(r["exact_rank_mismatch"].values()) for r in rows),
    )


if __name__ == "__main__":
    main()
