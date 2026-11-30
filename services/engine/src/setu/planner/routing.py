"""Exact integer-second evaluation of a finite directed route menu.

Edges have constant positive traversal times. Waits are allowed only at nodes
certified safe for the entire horizon. A no-stop segment is shifted as a unit
until all its traversal intervals are clear. Earliest arrival dominates at the
next safe node because any later departure there can be reproduced by waiting.
"""

from collections.abc import Mapping
from dataclasses import dataclass

MAX_ROUTES = 8
MAX_EDGES_PER_ROUTE = 64
MAX_HORIZON_S = 43200


@dataclass(frozen=True)
class Edge:
    id: str
    start: str
    end: str
    mode: str
    seconds: int
    closed: tuple[tuple[int, int], ...] = ()

    def __post_init__(self):
        if type(self.seconds) is not int or self.seconds <= 0:
            raise ValueError("travel duration must be positive integer seconds")
        if any(
            type(a) is not int or type(b) is not int or b <= a for a, b in self.closed
        ):
            raise ValueError("invalid restriction interval")


@dataclass(frozen=True)
class Leg:
    edge: str
    depart_s: int
    arrive_s: int


def _segment(edges, start_s, horizon_s, may_wait, checkpoint):
    departure = start_s
    while departure <= horizon_s:
        checkpoint()
        cursor = departure
        shift = departure
        legs = []
        for edge in edges:
            arrival = cursor + edge.seconds
            if arrival > horizon_s:
                return None
            for lo, hi in edge.closed:
                if cursor < hi and lo < arrival:
                    shift = max(shift, departure + hi - cursor)
            legs.append(Leg(edge.id, cursor, arrival))
            cursor = arrival
        if shift == departure:
            return legs
        if not may_wait:
            return None
        departure = shift
    return None


def earliest_route(
    graph: Mapping[str, Edge],
    routes,
    *,
    origin,
    entrance,
    mode,
    safe_wait,
    depart_s,
    horizon_s,
    checkpoint=lambda: None,
):
    """Return the earliest feasible trace in the declared menu, or None."""
    if not 0 <= depart_s <= horizon_s <= MAX_HORIZON_S:
        raise ValueError("invalid planning horizon")
    if len(routes) > MAX_ROUTES or any(
        len(path) > MAX_EDGES_PER_ROUTE for path in routes
    ):
        raise ValueError("unsupported_workload")
    best = None
    for path in routes:
        node = origin
        edges = []
        for edge_id in path:
            if edge_id not in graph:
                raise ValueError("route references unknown edge")
            edge = graph[edge_id]
            if edge.start != node or edge.mode != mode:
                break
            edges.append(edge)
            node = edge.end
        if len(edges) != len(path) or node != entrance:
            continue
        cursor = depart_s
        segment = []
        trace = []
        for index, edge in enumerate(edges):
            segment.append(edge)
            if edge.end in safe_wait or index == len(edges) - 1:
                legs = _segment(
                    segment,
                    cursor,
                    horizon_s,
                    segment[0].start in safe_wait,
                    checkpoint,
                )
                if legs is None:
                    break
                trace.extend(legs)
                cursor = legs[-1].arrive_s
                segment = []
        else:
            candidate = (cursor, tuple(path), tuple(trace))
            if best is None or candidate[:2] < best[:2]:
                best = candidate
    return None if best is None else best[2]
