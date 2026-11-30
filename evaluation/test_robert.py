import json
import runpy
from pathlib import Path

from setu.planner.wire import run


def test_snapshot_objectives_and_bounded_perturbations():
    package = Path(__file__).resolve().parents[1] / "regions/robert-v1/package.py"
    payload = runpy.run_path(str(package))["compile_package"]()
    result = run(json.dumps(payload))
    nominal = result["exercise_comparison"]["nominal"]
    assert nominal["water.v1"]["policy"]["initial"] == []
    assert any("inspect" in c for c in nominal["water.leximax.v2"]["policy"]["initial"])
    assert result["alternatives"][0]["initial"] == ()
    variations = result["exercise_comparison"]["variations"]
    assert len(variations) == 8 and all(
        r["status"] == "complete_within_declared_space" for r in variations
    )
    assert all(
        a["status"] == "complete_within_declared_space" for a in nominal.values()
    )
