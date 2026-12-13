"""Validated JSON entry point shared by local replay and leased solve jobs."""

from dataclasses import asdict
from fractions import Fraction
from typing import Literal

from pydantic import Field
from setu.contracts.water import Contract, Identifier

from .actions import Action, Crew, Menu, World
from .policies import Case, Result, Service, solve
from .routing import Edge


class RouteMenu(Contract):
    origin: Identifier
    destination: Identifier
    paths: tuple[tuple[str, ...], ...] = Field(max_length=8)


class PlannerInput(Contract):
    version: Literal["water-plan.v1"]
    district: Identifier
    crews: tuple[Crew, ...] = Field(min_length=1, max_length=2)
    actions: tuple[Action, ...] = Field(max_length=7)
    edges: tuple[Edge, ...] = Field(max_length=4096)
    routes: tuple[RouteMenu, ...] = Field(max_length=128)
    safe_wait: frozenset[str]
    depot: Identifier
    stock_ml: int = Field(ge=0)
    horizon_s: int = Field(gt=0, le=43200)
    deadline_s: int = Field(gt=0, le=43200)
    coverage_basis_points: int = Field(ge=0, le=10000)
    services: tuple[Service, ...] = Field(min_length=1, max_length=128)
    worlds: tuple[World, ...] = Field(min_length=1, max_length=8)
    # Partition uncertain edges into at most three explicitly correlated groups.
    access_groups: tuple[tuple[str, ...], ...] = Field(max_length=3)
    assumptions: tuple[Identifier, ...] = Field(min_length=1)

    def case(self):
        graph = {e.id: e for e in self.edges}
        routes = {(r.origin, r.destination): r.paths for r in self.routes}
        if len(graph) != len(self.edges) or len(routes) != len(self.routes):
            raise ValueError("duplicate graph identity")
        groups = [edge for group in self.access_groups for edge in group]
        if len(groups) != len(set(groups)) or not set(groups) <= set(graph):
            raise ValueError("invalid uncertainty partition")
        if any(edge not in groups for w in self.worlds for edge, _, _ in w.closures):
            raise ValueError("unassigned uncertain edge")
        if any(
            len(path) > 64 or any(e not in graph for e in path)
            for r in self.routes
            for path in r.paths
        ):
            raise ValueError("invalid route menu")
        if (
            any(len(e.closed) > 64 for e in self.edges)
            or any(len(w.closures) > 192 for w in self.worlds)
            or any(len(s.reachable) > 64 for s in self.services)
        ):
            raise ValueError("unsupported_workload")
        menu = Menu(
            self.crews,
            self.actions,
            graph,
            routes,
            self.safe_wait,
            self.depot,
            self.stock_ml,
            self.horizon_s,
        )
        return Case(
            menu,
            self.worlds,
            self.services,
            self.deadline_s,
            Fraction(self.coverage_basis_points, 10000),
            tuple(str(i) for i in range(len(self.access_groups))),
        )


def run(payload: str, **limits):
    try:
        spec = PlannerInput.model_validate_json(payload)
        case = spec.case()
        result = solve(case, **limits)
        if (
            spec.district in ("robert-exercise.v1", "imported-corridor.v1")
            and result.alternatives
            and not (limits.keys() - {"objective"})
        ):
            from .sensitivity import compare

            return {
                **asdict(result),
                "exercise_comparison": compare(
                    case, result, limits.get("objective", "water.v1")
                ),
            }
    except ValueError as exc:
        result = Result("invalid_input", (), 0, str(exc))
    return asdict(result)
