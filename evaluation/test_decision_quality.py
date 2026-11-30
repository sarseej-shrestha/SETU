import json
from dataclasses import replace

import pytest

from benchmark import account, baseline, generate
from setu.planner.actions import command_sets
from setu.planner.policies import solve
from setu.planner.wire import PlannerInput


def case_for(family):
    return PlannerInput.model_validate_json(json.dumps(generate(family, 271))).case()


@pytest.mark.parametrize("family", ["unsafe_recovery", "correlated_failures"])
def test_conditional_service_tails_and_robust_cost(family):
    case = case_for(family)
    robust = solve(case).alternatives[0]
    alternative = solve(case, objective="water.leximax.v2").alternatives[0]
    assert not robust.initial
    assert min(s.coverage for _, _, s in alternative.metrics) == 0
    assert (
        max(s.loss_people_hours for _, _, s in alternative.metrics)
        == robust.metrics[0][2].loss_people_hours
    )
    assert any(
        s.loss_people_hours < robust.metrics[0][2].loss_people_hours
        for _, _, s in alternative.metrics
    )
    for w in case.worlds:
        outcome = w.outcomes[0]
        commands = alternative.initial + dict(alternative.branches)[outcome]
        score = next(s for i, o, s in alternative.metrics if (i, o) == (w.id, outcome))
        assert account(case, w, commands) == (score.loss_people_hours, score.coverage)


def test_existing_commitment_through_horizon_needs_no_wait_at_future_destination():
    case = case_for("committed_crew")
    crew = replace(case.menu.crews[0], node="later-location")
    menu = replace(case.menu, crews=(crew, case.menu.crews[1]))
    choices = list(command_sets(menu, case.worlds))
    assert () in choices and all(c.crew != crew.id for cs in choices for c in cs)
    assert solve(replace(case, menu=menu)).status == "complete_within_declared_space"


def test_immediate_dispatch_retained_and_no_payment_for_irrelevant_information():
    case = case_for("no_inspection_needed")
    immediate, _ = baseline(case, "immediate_robust")
    assert immediate in list(command_sets(case.menu, case.worlds))
    for objective in ("water.v1", "water.leximax.v2"):
        assert all(
            c.action != "inspect"
            for c in solve(case, objective=objective).alternatives[0].initial
        )
    assert solve(case, objective="unknown").status == "invalid_input"
