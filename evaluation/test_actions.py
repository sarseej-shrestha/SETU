from setu.planner.actions import (
    Action,
    Crew,
    Edge,
    Menu,
    World,
    command_sets,
    validate_menu,
)


def menu():
    crews = tuple(
        Crew(i, "depot", "van", frozenset(["deliver", "observe"]), 0, 100)
        for i in ("a", "b")
    )
    actions = (
        Action("water", "respond", "tank", "village", "deliver", 5, 60, 3),
        Action("inspect", "inspect", "gauge", "bridge", "observe", 6, 0, 1),
    )
    graph = {i: Edge(i, "depot", i, "van", 4) for i in ("tank", "gauge")}
    return Menu(
        crews,
        actions,
        graph,
        {("depot", i): ((i,),) for i in graph},
        frozenset(["depot", *graph]),
        "depot",
        100,
        60,
    )


def test_initial_joint_menu():
    m = menu()
    validate_menu(m)
    sets = list(command_sets(m, [World("open", (), ("open",))]))
    assert len(sets) == 7
    assert () in sets
    pair = next(x for x in sets if len(x) == 2)
    assert {c.finish_s for c in pair} == {9, 10}
    assert len({c.crew for c in pair}) == 2


def test_common_route_must_survive_all_worlds():
    worlds = [
        World("open", (), ("open",)),
        World("closed", (("tank", 0, 60),), ("closed",)),
    ]
    assert all(c.action != "water" for cs in command_sets(menu(), worlds) for c in cs)
