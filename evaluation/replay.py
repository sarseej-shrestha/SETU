"""Evaluator owns future releases and never passes the trajectory to the decision function."""

from setu.planner.observations import Observation


def replay(releases: tuple[Observation, ...], epochs, decide):
    ordered = sorted(set(releases))
    history = []
    decisions = []
    offset = 0
    previous = -1
    for epoch in epochs:
        if epoch <= previous:
            raise ValueError("decision epochs must increase")
        previous = epoch
        while offset < len(ordered) and ordered[offset].available_s <= epoch:
            history.append(ordered[offset])
            offset += 1
        decisions.append((epoch, tuple(history), decide(epoch, tuple(history))))
    return decisions
