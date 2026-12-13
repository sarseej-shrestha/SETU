"""Joint command enumeration for the bounded water response menu.

Each response carries water from one shared dispatch stock to a staffed
service site. Crews and stock stay committed until transfer completes.
An inspection occupies a crew through observation and result release.
Routes in common commands must be safe in every compatible trajectory.
"""

from dataclasses import dataclass
from itertools import product
from typing import Literal

from .routing import Edge, Leg, earliest_route


@dataclass(frozen=True)
class Crew:
    id: str
    node: str
    mode: str
    capabilities: frozenset[str]
    available_s: int  # includes any noninterruptible initial commitment
    payload_ml: int


@dataclass(frozen=True)
class Action:
    id: str
    kind: Literal["respond", "inspect"]
    target_node: str
    target: str  # site ID or inspection ID
    required: str
    duration_s: int
    load_ml: int
    cost: int
    alternate_loads_ml: tuple[int, ...] = ()


@dataclass(frozen=True)
class Command:
    crew: str
    action: str
    start_s: int
    finish_s: int
    target_node: str
    route: tuple[Leg, ...]
    load_ml: int


@dataclass(frozen=True)
class World:
    id: str
    closures: tuple[tuple[str, int, int], ...]
    outcomes: tuple[str, ...]  # compatible results of the one designated inspection


@dataclass(frozen=True)
class Menu:
    crews: tuple[Crew, ...]
    actions: tuple[Action, ...]
    graph: dict[str, Edge]
    routes: dict[tuple[str, str], tuple[tuple[str, ...], ...]]
    safe_wait: frozenset[str]
    depot_node: str
    stock_ml: int
    horizon_s: int


def validate_menu(menu: Menu):
    if (
        len(menu.crews) > 2
        or sum(a.kind == "respond" for a in menu.actions) > 6
        or sum(a.kind == "inspect" for a in menu.actions) > 1
        or not 0 < menu.horizon_s <= 43200
    ):
        raise ValueError("unsupported_workload")
    if not menu.crews or not menu.safe_wait or menu.stock_ml < 0:
        raise ValueError("missing_inputs")
    for items in (menu.crews, menu.actions):
        if len({x.id for x in items}) != len(items):
            raise ValueError("duplicate identity")
    if any(c.available_s < 0 or c.payload_ml < 0 for c in menu.crews):
        raise ValueError("invalid resource")
    for a in menu.actions:
        if (
            a.kind not in ("respond", "inspect")
            or len(a.alternate_loads_ml) > 2
            or len(set(a.alternate_loads_ml)) != len(a.alternate_loads_ml)
            or any(not 0 < size < a.load_ml for size in a.alternate_loads_ml)
            or a.duration_s <= 0
            or min(a.cost, a.load_ml) < 0
            or (a.kind == "inspect") != (a.load_ml == 0)
        ):
            raise ValueError("invalid action")


def robust_graph(graph, worlds):
    restrictions = {key: set(e.closed) for key, e in graph.items()}
    for world in worlds:
        for edge, lo, hi in world.closures:
            if edge not in graph:
                raise ValueError("unknown restricted edge")
            restrictions[edge].add((lo, hi))
    return {
        key: Edge(
            e.id, e.start, e.end, e.mode, e.seconds, tuple(sorted(restrictions[key]))
        )
        for key, e in graph.items()
    }


def command_sets(
    menu,
    worlds,
    *,
    clock_s=0,
    previous=(),
    allow_inspection=True,
    checkpoint=lambda: None,
):
    """Omitting a crew means wait at a safe location or continue its recorded commitment."""
    checkpoint()
    graph = robust_graph(menu.graph, worlds)
    options = []
    previous_actions = {c.action for c in previous}
    for crew in sorted(menu.crews, key=lambda c: c.id):
        prior = next((c for c in reversed(previous) if c.crew == crew.id), None)
        node = prior.target_node if prior else crew.node
        available = prior.finish_s if prior else crew.available_s
        choices = (
            [None] if available >= menu.horizon_s or node in menu.safe_wait else []
        )
        for action in sorted(menu.actions, key=lambda a: a.id):
            if (
                action.id in previous_actions
                or (action.kind == "inspect" and not allow_inspection)
                or action.required not in crew.capabilities
            ):
                continue
            if action.load_ml and node != menu.depot_node:
                continue
            start = max(clock_s, available)
            if (
                start > menu.horizon_s
                or (start > available and node not in menu.safe_wait)
                or action.target_node not in menu.safe_wait
            ):
                continue
            paths = (
                ((),)
                if node == action.target_node
                else menu.routes.get((node, action.target_node), ())
            )
            legs = earliest_route(
                graph,
                paths,
                origin=node,
                entrance=action.target_node,
                mode=crew.mode,
                safe_wait=menu.safe_wait,
                depart_s=start,
                horizon_s=menu.horizon_s,
                checkpoint=checkpoint,
            )
            if legs is None:
                continue
            finish = (legs[-1].arrive_s if legs else start) + action.duration_s
            if finish <= menu.horizon_s:
                choices.extend(
                    Command(
                        crew.id,
                        action.id,
                        start,
                        finish,
                        action.target_node,
                        legs,
                        load,
                    )
                    for load in (action.load_ml, *sorted(action.alternate_loads_ml))
                    if load <= min(crew.payload_ml, menu.stock_ml)
                )
        options.append(choices)
    for choices in product(*options):
        commands = tuple(c for c in choices if c is not None)
        if len({c.action for c in commands}) != len(commands):
            continue
        if sum(c.load_ml for c in (*previous, *commands)) <= menu.stock_ml:
            yield commands
