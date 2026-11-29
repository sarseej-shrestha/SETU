from dataclasses import replace
from fractions import Fraction

from setu.planner.actions import Action, Edge, World
from setu.planner.policies import Case, Service, solve
from test_actions import menu


def case():
    m = menu()
    # Two alternative district entrances feed the same origin. A branch can act
    # only after observing which crossing is available.
    edge = Edge("alternate", "depot", "second", "van", 4)
    m = replace(
        m,
        graph=m.graph | {"alternate": edge},
        safe_wait=m.safe_wait | {"second"},
        routes=m.routes | {("depot", "second"): (("alternate",),)},
        actions=m.actions
        + (Action("water2", "respond", "second", "village", "deliver", 5, 60, 3),),
    )
    worlds = (
        World("east", (("alternate", 0, 60),), ("east",)),
        World("west", (("tank", 0, 60),), ("west",)),
    )
    return Case(
        m,
        worlds,
        (Service("village", 10, 360, 3600, 0, ((0, 60),)),),
        40,
        Fraction(1),
        ("crossings",),
    )


def test_contingent_inspection():
    result = solve(case())
    assert result.status == "complete_within_declared_space"
    policy = result.alternatives[0]
    assert [c.action for c in policy.initial] == ["inspect"]
    assert {o: cs[0].action for o, cs in policy.branches} == {
        "east": "water",
        "west": "water2",
    }
    assert all(
        s.coverage == 1 and s.loss_people_hours == Fraction(19, 360)
        for _, _, s in policy.metrics
    )


def test_inconclusive_has_no_robust_value():
    c = case()
    c = replace(
        c, worlds=tuple(replace(w, outcomes=("inconclusive",)) for w in c.worlds)
    )
    best = solve(c).alternatives[0]
    assert best.initial == () and best.metrics[0][-1].coverage == 0


def test_limits_and_cancellation():
    assert (
        solve(case(), cancelled=lambda: True).status
        == "timeout_without_feasible_policy"
    )
    result = solve(case(), max_policies=1)
    assert result.status == "feasible_incomplete" and result.evaluated == 1
    assert (
        solve(replace(case(), access_groups=("a", "b", "c", "d"))).status
        == "invalid_input"
    )
