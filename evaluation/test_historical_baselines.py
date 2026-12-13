"""Separate equality of scored water losses from equality of issued commands."""

import json

import benchmark
from decision_comparison import CONFIRMATION_SEEDS, payload


def test_historical_heuristics_can_differ_without_changing_water_loss():
    compared = different = trajectories = 0
    differing_families = set()
    names = ("time_aware_greedy", "broad_inspection", "targeted_inspection")
    for family in benchmark.FAMILIES:
        if family == "missing_demand":
            continue  # The historical planner rejects this invalid request.
        for seed in CONFIRMATION_SEEDS:
            case = benchmark.PlannerInput.model_validate_json(
                json.dumps(payload(family, seed, True))
            ).case()
            policies = [benchmark.baseline(case, name) for name in names]
            compared += 1
            if any(policy != policies[0] for policy in policies[1:]):
                different += 1
                differing_families.add(family)
            for world in case.worlds:
                observed = world.outcomes[seed % len(world.outcomes)]
                losses = []
                for initial, branches in policies:
                    label = (
                        observed
                        if any(c.action == "inspect" for c in initial)
                        else "unconditional"
                    )
                    loss, _ = benchmark.account(case, world, initial + branches[label])
                    losses.append(loss)
                assert losses[0] == losses[1] == losses[2]
                trajectories += 1
    assert (compared, different, len(differing_families), trajectories) == (
        120,
        48,
        6,
        240,
    )
