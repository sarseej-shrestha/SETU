"""Prospective synthetic exercise design. No assigned likelihood for either world."""

import random

DEV = (3, 7)
CONFIRM = (2039, 3373, 5281, 7079, 8089, 9533)
FAMILIES = (
    "clear",
    "long closure",
    "temporary",
    "slow report",
    "no result",
    "conflicting reports",
    "small vehicle",
    "short supply",
)


def scenario(family, seed):
    rng = random.Random(seed)
    first, cross = rng.randint(3, 9), rng.randint(3, 11)
    horizon = 120
    obs = rng.randint(3, 12) if family != "slow report" else 105
    stock = 450 if family == "short supply" else 900
    capacity = 450 if family == "small vehicle" else 900
    stop = (
        0
        if family == "clear"
        else rng.randint(24, 54)
        if family == "temporary"
        else horizon
    )
    worlds = []
    for w in ("clear", "blocked"):
        outcomes = [w]
        if family == "no result":
            outcomes = ["unknown"]
        if family == "conflicting reports":
            outcomes.append("unknown")
        worlds.append(
            dict(
                id=w,
                closures=[["cross", 0, stop]] if stop and w == "blocked" else [],
                outcomes=outcomes,
            )
        )
    return dict(
        version="water-plan.v1",
        district="development-corridor",
        depot="yard",
        horizon_s=horizon,
        deadline_s=rng.randint(57, 100),
        coverage_basis_points=9000,
        stock_ml=stock,
        crews=[
            dict(
                id="driver",
                node="yard",
                mode="motor",
                capabilities=["deliver"],
                available_s=rng.randrange(4),
                payload_ml=capacity,
            ),
            dict(
                id="observer",
                node="yard",
                mode="motor",
                capabilities=["observe"],
                available_s=0,
                payload_ml=0,
            ),
        ],
        actions=[
            dict(
                id="water",
                kind="respond",
                target_node="site",
                target="group",
                required="deliver",
                duration_s=4,
                load_ml=900,
                cost=3,
            ),
            dict(
                id="inspect",
                kind="inspect",
                target_node="crossing",
                target="crossing",
                required="observe",
                duration_s=obs,
                load_ml=0,
                cost=1,
            ),
        ],
        edges=[
            dict(
                id="approach",
                start="yard",
                end="crossing",
                mode="motor",
                seconds=first,
                closed=[],
            ),
            dict(
                id="cross",
                start="crossing",
                end="site",
                mode="motor",
                seconds=cross,
                closed=[],
            ),
        ],
        routes=[
            dict(origin="yard", destination="crossing", paths=[["approach"]]),
            dict(origin="yard", destination="site", paths=[["approach", "cross"]]),
        ],
        safe_wait=["yard", "crossing", "site"],
        services=[
            dict(
                origin="group",
                people=rng.randint(6, 12),
                rate_ml_h=1800,
                throughput_ml_h=rng.randint(12, 18) * 1000,
                initial_ml=0,
                reachable=[[0, horizon]],
            )
        ],
        worlds=worlds,
        access_groups=[["cross"]],
        assumptions=[
            "Uncalibrated exercise. One delivery, two permitted package sizes 450 and 900 mL."
        ],
    )
