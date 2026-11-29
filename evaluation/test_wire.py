import json
from pathlib import Path

from hypothesis import given
from hypothesis import strategies as st
from setu.planner.routing import Edge, earliest_route
from setu.planner.wire import run

FIXTURE = (
    Path(__file__).resolve().parents[1]
    / "tests/fixtures/reference/parallel-access.json"
)


def test_saved_replay_and_unknown_inputs():
    payload = FIXTURE.read_text()
    first = run(payload)
    assert first == run(payload)
    assert first["status"] == "complete_within_declared_space"
    assert first["evaluated"] == 9
    data = json.loads(payload)
    data["access_groups"] = []
    assert run(json.dumps(data))["status"] == "invalid_input"


@given(st.lists(st.tuples(st.integers(0, 12), st.integers(1, 5)), max_size=5))
def test_timed_routing_against_second_by_second_departures(closures):
    blocked = tuple((lo, lo + duration) for lo, duration in closures)
    graph = {
        "x": Edge("x", "base", "bridge", "van", 3),
        "y": Edge("y", "bridge", "site", "van", 4, blocked),
    }
    trace = earliest_route(
        graph,
        (("x", "y"),),
        origin="base",
        entrance="site",
        mode="van",
        safe_wait={"base"},
        depart_s=0,
        horizon_s=18,
    )
    expected = next(
        (
            start + 7
            for start in range(12)
            if all(
                not (lo <= t < hi)
                for t in range(start + 3, start + 7)
                for lo, hi in blocked
            )
        ),
        None,
    )
    assert (None if trace is None else trace[-1].arrive_s) == expected
