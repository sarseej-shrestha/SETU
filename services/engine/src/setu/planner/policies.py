"""Enumerate complete policies over the declared route, action and observation menus."""

from dataclasses import dataclass
from fractions import Fraction
from itertools import product
from time import monotonic

from .actions import Command, Menu, World, command_sets, validate_menu
from .verify import verify_commands


@dataclass(frozen=True)
class Service:
    """One disjoint origin allocated exclusively to one staffed water site."""

    origin: str
    people: int
    rate_ml_h: int  # exercise/operator-supplied per-person rate
    throughput_ml_h: int
    initial_ml: int
    reachable: tuple[
        tuple[int, int], ...
    ]  # intersection of site hours and accessible intervals


@dataclass(frozen=True)
class Case:
    menu: Menu
    worlds: tuple[World, ...]
    services: tuple[Service, ...]
    deadline_s: int
    floor: Fraction
    access_groups: tuple[str, ...]


@dataclass(frozen=True)
class Score:
    loss_people_hours: Fraction
    coverage: Fraction
    cost: int


@dataclass(frozen=True)
class Candidate:
    initial: tuple[Command, ...]
    branches: tuple[tuple[str, tuple[Command, ...]], ...]
    metrics: tuple[tuple[str, str, Score], ...]
    rank: tuple


@dataclass(frozen=True)
class Result:
    status: str
    alternatives: tuple[Candidate, ...]
    evaluated: int
    reason: str = ""


def evaluate(case, commands):
    actions = {a.id: a for a in case.menu.actions}
    horizon = case.menu.horizon_s
    served_hours = Fraction()
    deadline_served = Fraction()
    population = sum(s.people for s in case.services)
    for site in case.services:
        deliveries = {}
        for c in commands:
            if c.load_ml and actions[c.action].target == site.origin:
                deliveries[c.finish_s] = deliveries.get(c.finish_s, 0) + c.load_ml
        events = {0, horizon, case.deadline_s, *deliveries}
        for lo, hi in site.reachable:
            events.update((lo, hi))
        stock = Fraction(site.initial_ml)
        points = sorted(events)
        for i, now in enumerate(points):
            stock += deliveries.get(now, 0)
            open_now = any(lo <= now < hi for lo, hi in site.reachable)
            # When deadline equals the horizon use the final interval's left limit.
            flow = (
                min(site.people * site.rate_ml_h, site.throughput_ml_h)
                if open_now
                else 0
            )
            if now == case.deadline_s and now < horizon and stock > 0:
                deadline_served += Fraction(flow, site.rate_ml_h)
            if now == horizon:
                break
            needed = Fraction(flow * (points[i + 1] - now), 3600)
            if (
                points[i + 1] == horizon == case.deadline_s
                and stock > 0
                and stock >= needed
            ):
                deadline_served += Fraction(flow, site.rate_ml_h)
            drawn = min(stock, needed)
            served_hours += drawn / site.rate_ml_h
            stock -= drawn
    return Score(
        Fraction(population * horizon, 3600) - served_hours,
        deadline_served / population,
        sum(actions[c.action].cost for c in commands),
    )


def _key(commands):
    return tuple(
        (
            c.crew,
            c.action,
            c.start_s,
            c.finish_s,
            tuple((l.edge, l.depart_s) for l in c.route),
        )
        for c in commands
    )


def validate(case):
    validate_menu(case.menu)
    if len(case.access_groups) > 3 or len(case.worlds) > 8:
        raise ValueError("unsupported_workload")
    if (
        not case.worlds
        or not case.services
        or not 0 < case.deadline_s <= case.menu.horizon_s
        or not 0 <= case.floor <= 1
    ):
        raise ValueError("invalid target")
    origins = {s.origin for s in case.services}
    if len(origins) != len(case.services) or len({w.id for w in case.worlds}) != len(
        case.worlds
    ):
        raise ValueError("duplicate origin or scenario")
    for s in case.services:
        if min(s.people, s.rate_ml_h) <= 0 or min(s.throughput_ml_h, s.initial_ml) < 0:
            raise ValueError("invalid service quantity")
        if any(not 0 <= lo < hi <= case.menu.horizon_s for lo, hi in s.reachable):
            raise ValueError("invalid service interval")
    for a in case.menu.actions:
        if a.kind == "respond" and a.target not in origins:
            raise ValueError("unknown delivery target")
    if any(not w.outcomes or len(set(w.outcomes)) > 4 for w in case.worlds):
        raise ValueError("invalid observation menu")
    if len({o for w in case.worlds for o in w.outcomes}) > 4:
        raise ValueError("unsupported_workload")


def solve(
    case: Case, *, max_policies=10000, timeout_s=4.0, cancelled=lambda: False
) -> Result:
    end = monotonic() + timeout_s
    best = []
    count = 0
    try:
        validate(case)
        if not 1 <= max_policies <= 10000:
            raise ValueError("unsupported_workload")
        inspections = {a.id for a in case.menu.actions if a.kind == "inspect"}
        for initial in command_sets(case.menu, case.worlds):
            inspect = next((c for c in initial if c.action in inspections), None)
            epoch = (
                inspect.finish_s
                if inspect
                else max((c.finish_s for c in initial), default=0)
            )
            groups = {}
            for world in case.worlds:
                for outcome in (
                    sorted(set(world.outcomes)) if inspect else ["unconditional"]
                ):
                    groups.setdefault(outcome, []).append(world)
            outcomes = sorted(groups)
            menus = [
                tuple(
                    command_sets(
                        case.menu,
                        groups[o],
                        clock_s=epoch,
                        previous=initial,
                        allow_inspection=False,
                    )
                )
                for o in outcomes
            ]
            for followups in product(*menus):
                if cancelled() or monotonic() >= end or count >= max_policies:
                    return Result(
                        "feasible_incomplete"
                        if best
                        else "timeout_without_feasible_policy",
                        tuple(best),
                        count,
                        "search interrupted or bounded",
                    )
                count += 1
                branches = tuple(zip(outcomes, followups))
                metrics = []
                for outcome, commands in branches:
                    for world in groups[outcome]:
                        verify_commands(
                            case.menu,
                            world,
                            initial + commands,
                            epoch_s=epoch,
                            initial_count=len(initial),
                        )
                    score = evaluate(case, initial + commands)
                    metrics.extend((w.id, outcome, score) for w in groups[outcome])
                coverage = min(s.coverage for _, _, s in metrics)
                loss = max(s.loss_people_hours for _, _, s in metrics)
                cost = max(s.cost for _, _, s in metrics)
                rank = (
                    coverage < case.floor,
                    -coverage if coverage < case.floor else 0,
                    loss,
                    cost,
                    _key(initial),
                    tuple((o, _key(cs)) for o, cs in branches),
                )
                best.append(Candidate(initial, branches, tuple(metrics), rank))
                best.sort(key=lambda c: c.rank)
                del best[3:]
    except ValueError as exc:
        return Result("invalid_input", (), 0, str(exc))
    return Result(
        "complete_within_declared_space" if best else "no_feasible_policy",
        tuple(best),
        count,
    )
