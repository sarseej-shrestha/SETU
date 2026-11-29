import pytest
from replay import replay
from setu.planner.observations import Observation, history_at


def test_no_future_release():
    def decide(clock, history):
        return history[-1].outcome if history else "wait"

    open_result = Observation(15, "bridge", "open")
    closed = Observation(15, "bridge", "closed")
    first = replay((open_result, open_result), [0, 14, 15], decide)
    second = replay((closed,), [0, 14, 15], decide)
    assert first[:2] == second[:2]
    assert first[-1] == (15, (open_result,), "open")
    assert second[-1][-1] == "closed"


def test_reordered_inconclusive_and_conflict():
    a = Observation(3, "east", "inconclusive")
    b = Observation(4, "west", "closed")
    assert history_at((b, a, a), 4) == (a, b)
    assert history_at((a, b), 2) == ()
    with pytest.raises(ValueError, match="conflicting"):
        history_at((a, Observation(5, "east", "open")), 5)
