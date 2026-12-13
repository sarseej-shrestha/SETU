import json
from dataclasses import replace
import pytest
from design import scenario
from setu.planner.wire import PlannerInput
from setu.planner.policies import solve
from setu.planner.verify import verify_commands


def test_carrier_can_reserve_only_declared_pack():
    payload = scenario("clear", 3)
    payload["actions"][0]["alternate_loads_ml"] = [450]
    payload["crews"][0]["payload_ml"] = 500
    case = PlannerInput.model_validate_json(json.dumps(payload)).case()
    policy = solve(case).alternatives[0]
    water = next(
        c for c in policy.initial + policy.branches[0][1] if c.action == "water"
    )
    assert water.load_ml == 450
    with pytest.raises(ValueError, match="invalid loading"):
        verify_commands(
            case.menu, case.worlds[0], (replace(water, load_ml=470),), initial_count=1
        )
    payload["actions"][0]["alternate_loads_ml"] = [900]
    assert (
        solve(PlannerInput.model_validate_json(json.dumps(payload)).case()).status
        == "invalid_input"
    )
