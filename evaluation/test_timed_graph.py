import pytest
from setu.planner.routing import Edge, earliest_route


def route(graph, paths=(("a", "b"),), **kwargs):
    options = {
        "origin": "base",
        "entrance": "tank",
        "mode": "truck",
        "safe_wait": {"base"},
        "depart_s": 0,
        "horizon_s": 100,
    }
    return earliest_route({e.id: e for e in graph}, paths, **(options | kwargs))


def test_shift_at_safe_base_for_closure_during_second_traversal():
    edges = [
        Edge("a", "base", "bridge", "truck", 4),
        Edge("b", "bridge", "tank", "truck", 5, ((7, 12),)),
    ]
    legs = route(edges)
    assert [(x.depart_s, x.arrive_s) for x in legs] == [(8, 12), (12, 17)]
    assert route(edges, safe_wait=set()) is None
    assert route(edges, horizon_s=16) is None
    assert route(edges, mode="foot") is None
    assert route(edges, origin="tank", entrance="base") is None


def test_menus_layers_and_exact_closure_endpoint():
    edges = [
        Edge("a", "base", "overpass", "truck", 4),
        Edge("b", "underpass", "tank", "truck", 1),
        Edge("c", "base", "tank", "truck", 10, ((10, 12),)),
    ]
    assert route(edges) is None
    assert route(edges, (("a", "b"), ("c",)))[0].arrive_s == 10
    with pytest.raises(ValueError, match="unsupported_workload"):
        route(edges, [("c",)] * 9)


def test_no_travel_at_entrance():
    assert route([], ((),), origin="tank") == ()
