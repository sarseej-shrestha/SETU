import json
from pathlib import Path

import pytest
from setu.worker.decision import solve_snapshot


def test_snapshot_replay_binds_mode_objective_revision_and_engine():
    payload = json.loads(
        (
            Path(__file__).parents[1] / "tests/fixtures/reference/parallel-access.json"
        ).read_text()
    )
    snapshot = dict(
        planner=payload,
        objective_version="water.v1",
        engine_revision="version-A",
        input_revision=4,
        data_mode="exercise",
        decision_contract="decision.v1",
    )
    a = solve_snapshot(snapshot, "a" * 64)
    alternate = dict(snapshot, objective_version="water.leximax.v2")
    b = solve_snapshot(alternate, "b" * 64)
    assert a["alternatives"][0]["policy_hash"] != b["alternatives"][0]["policy_hash"]
    assert b == solve_snapshot(json.loads(json.dumps(alternate)), "b" * 64)
    for p in b["alternatives"]:
        assert p["decision"] == dict(
            objective_version="water.leximax.v2",
            engine_revision="version-A",
            input_revision=4,
            data_mode="exercise",
            input_hash="b" * 64,
        )
    with pytest.raises(ValueError):
        solve_snapshot(dict(alternate, data_mode="live"), "b" * 64)
    with pytest.raises(ValueError):
        solve_snapshot(dict(alternate, objective_version="water.v3"), "b" * 64)
    old = solve_snapshot({"planner": payload}, None)
    assert "decision" not in old and "decision" not in old["alternatives"][0]
