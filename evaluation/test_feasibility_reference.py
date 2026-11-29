import pytest
from feasibility_reference import Activity, check_nonanticipativity, verify_trace


def verify(*steps):
    return verify_trace(
        steps,
        horizon_s=100,
        crews=("a", "b"),
        commitments={"a": [(0, 10)]},
        closures={"bridge": [(20, 30)]},
        stock_ml={"lot": 100},
    )


@pytest.mark.parametrize(
    "steps,message",
    [
        ([Activity("a", 5, 15)], "crew conflict"),
        ([Activity("b", 0, 10), Activity("b", 9, 14)], "crew conflict"),
        ([Activity("b", 10, 21, edge="bridge")], "forbidden traversal"),
        (
            [
                Activity("a", 10, 12, draw_lot="lot", draw_ml=70),
                Activity("b", 0, 5, draw_lot="lot", draw_ml=31),
            ],
            "insufficient stock",
        ),
    ],
)
def test_rejects_infeasible(steps, message):
    with pytest.raises(ValueError, match=message):
        verify(*steps)


def test_half_open_boundary_and_shared_draw():
    assert verify(
        Activity("a", 10, 20, "bridge", "lot", 30),
        Activity("b", 30, 41, "bridge", "lot", 70),
    ) == {"lot": 0}


def test_hidden_information():
    with pytest.raises(ValueError, match="leakage"):
        check_nonanticipativity([((), "inspect"), ((), "respond")])
    check_nonanticipativity([(("open",), "respond"), (("closed",), "wait")])
