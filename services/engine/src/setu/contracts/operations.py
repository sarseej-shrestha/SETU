"""Wire contracts for version 1 operational records and immutable solve inputs."""

import json
from datetime import datetime
from hashlib import sha256
from typing import Annotated, Literal, Self
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import AfterValidator, Field, model_validator

from .water import Contract, Identifier


# Preserve precision in the wire string. Canonical UTC avoids local clock ambiguity.
def valid_time(value: str) -> str:
    datetime.fromisoformat(value)
    return value


UTC = Annotated[
    str,
    Field(
        pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$",
        json_schema_extra={"format": "date-time"},
    ),
    AfterValidator(valid_time),
]
Count = Annotated[int, Field(ge=0, le=9007199254740991)]
Positive = Annotated[int, Field(gt=0, le=9007199254740991)]
Digest = Annotated[str, Field(pattern="^[a-f0-9]{64}$")]
Position = tuple[
    Annotated[float, Field(ge=-180, le=180)], Annotated[float, Field(ge=-90, le=90)]
]


class Window(Contract):
    start: UTC
    end: UTC

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if datetime.fromisoformat(self.end) <= datetime.fromisoformat(self.start):
            raise ValueError("empty or reversed time interval")
        return self


class Record(Contract):
    version: Literal["setu.v1"]
    organization_id: UUID
    incident_id: UUID
    id: UUID
    revision: Positive


class Incident(Record):
    kind: Literal["incident"]
    title: Identifier
    timezone: Identifier
    mode: Literal["live", "historical", "exercise"]

    @model_validator(mode="after")
    def check_incident(self) -> Self:
        if self.id != self.incident_id:
            raise ValueError("incident identity mismatch")
        try:
            ZoneInfo(self.timezone)
        except KeyError as exc:
            raise ValueError("unknown incident timezone") from exc
        return self


class Footprint(Contract):
    crs: Literal["OGC:CRS84"]
    ring: tuple[Position, ...] = Field(min_length=4)

    @model_validator(mode="after")
    def closed(self) -> Self:
        if self.ring[0] != self.ring[-1] or len(set(self.ring)) < 3:
            raise ValueError("invalid exterior ring")
        return self


class SourceTime(Contract):
    time: UTC | None
    precision: Literal["day", "minute", "second", "fractional", "unknown"]

    @model_validator(mode="after")
    def check_precision(self) -> Self:
        if (self.time is None) != (self.precision == "unknown"):
            raise ValueError("unknown timestamp requires unknown precision")
        return self


class Evidence(Record):
    kind: Literal["evidence"]
    source: Identifier
    source_revision: Identifier
    payload_sha256: Digest
    observed: SourceTime
    issued: SourceTime
    received: UTC
    validity: Window | None
    footprint: Footprint | None
    units: Identifier | None
    datum: Identifier | None
    flags: tuple[Identifier, ...]
    provenance: Identifier
    review: Literal["pending", "accepted", "rejected"]


class Restriction(Contract):
    effective: Window
    reason: Identifier
    modes: tuple[Identifier, ...] = Field(min_length=1)


class Road(Record):
    kind: Literal["road"]
    from_node: UUID
    to_node: UUID
    line_crs84: tuple[Position, ...] = Field(min_length=2)
    modes: tuple[Identifier, ...] = Field(min_length=1)
    traversal_s: Positive
    bridge: bool
    tunnel: bool
    layer: int
    restrictions: tuple[Restriction, ...]


class Site(Record):
    kind: Literal["service"]
    entrance: UUID
    service: Literal["water", "clinic", "shelter"]
    open_intervals: tuple[Window, ...]
    setup_s: Count
    water_stock_ml: Count | None
    water_throughput_ml_h: Count | None
    staff: Count | None
    access_modes: tuple[Identifier, ...]

    @model_validator(mode="after")
    def separate_units(self) -> Self:
        if self.service != "water" and (
            self.water_stock_ml is not None or self.water_throughput_ml_h is not None
        ):
            raise ValueError("water quantities require water service")
        return self


class Demand(Record):
    kind: Literal["demand"]
    origin_node: UUID
    people: Count | None
    water_ml_per_person_hour: Positive | None
    mobility_mode: Identifier
    provenance: Identifier
    missing_flags: tuple[Identifier, ...]


class Commitment(Contract):
    interval: Window
    destination: UUID
    interruptible: bool


class Resource(Record):
    kind: Literal["resource"]
    location_node: UUID
    available: Window
    capabilities: tuple[Identifier, ...]
    equipment: tuple[Identifier, ...]
    stock_ml: Count
    commitments: tuple[Commitment, ...]


class Scenario(Record):
    kind: Literal["scenario"]
    restrictions: tuple[tuple[UUID, Restriction], ...]
    assumptions: tuple[Identifier, ...]
    provenance: Identifier


class Inspection(Record):
    kind: Literal["inspection"]
    node: UUID
    permitted_resources: tuple[UUID, ...] = Field(min_length=1)
    travel_s: Count
    observation_s: Positive
    result_delay_s: Count
    possible_outcomes: tuple[Identifier, ...] = Field(min_length=1)
    reliability_assumption: Identifier

    @model_validator(mode="after")
    def outcomes(self) -> Self:
        if "inconclusive" not in self.possible_outcomes:
            raise ValueError("missing inconclusive outcome")
        return self


class Command(Contract):
    resource_id: UUID
    action: Literal["wait", "continue", "inspect", "respond", "review"]
    target_id: UUID
    interval: Window


class Branch(Contract):
    inspection_id: UUID
    observed_outcome: Identifier
    commands: tuple[Command, ...]


class Metric(Contract):
    scenario_id: UUID
    unmet_person_seconds: Count
    deadline_people_served: Count


class Policy(Record):
    kind: Literal["policy"]
    input_hash: Digest
    initial: tuple[Command, ...]
    branches: tuple[Branch, ...]
    on_unknown: Literal["stop", "review"]
    assumptions: tuple[Identifier, ...]
    metrics: tuple[Metric, ...]
    search_scope: Identifier
    status: Literal["complete_within_declared_space", "feasible_incomplete"]


class Transition(Contract):
    actor: UUID
    at: UTC
    state: Literal["reserved", "acknowledged", "underway", "completed", "cancelled"]


class Assignment(Record):
    kind: Literal["assignment"]
    policy_id: UUID
    run_id: UUID
    resource_id: UUID
    reservation: Window
    history: tuple[Transition, ...] = Field(min_length=1)
    outcome_evidence: tuple[UUID, ...]


Input = Annotated[
    Evidence | Road | Site | Demand | Resource | Scenario | Inspection,
    Field(discriminator="kind"),
]


class SolveSnapshot(Contract):
    version: Literal["snapshot.v1"]
    incident: Incident
    region_version: UUID
    engine_revision: Identifier
    objective_version: Literal["water.v1"]
    planning_clock: UTC
    horizon_s: Annotated[int, Field(gt=0, le=43200)]
    inputs: tuple[Input, ...]
    candidate_routes: tuple[tuple[UUID, ...], ...]
    assumptions: tuple[Identifier, ...]

    @model_validator(mode="after")
    def scoped(self) -> Self:
        seen = set()
        for item in self.inputs:
            if (item.organization_id, item.incident_id) != (
                self.incident.organization_id,
                self.incident.id,
            ):
                raise ValueError("snapshot scope mismatch")
            if item.id in seen:
                raise ValueError("duplicate snapshot input")
            seen.add(item.id)
        return self

    def fingerprint(self) -> str:
        payload = json.dumps(
            self.model_dump(mode="json"),
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        return sha256(payload.encode()).hexdigest()


class OperationalPayload(Contract):
    record: (
        Annotated[
            Incident
            | Evidence
            | Road
            | Site
            | Demand
            | Resource
            | Scenario
            | Inspection
            | Policy
            | Assignment,
            Field(discriminator="kind"),
        ]
        | SolveSnapshot
    )
