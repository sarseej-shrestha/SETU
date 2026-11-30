"""Single-district exercise input for the independent water accounting reference."""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

Quantity = Annotated[int, Field(ge=0)]
Positive = Annotated[int, Field(gt=0)]
Identifier = Annotated[str, Field(min_length=1)]


class Contract(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True)


class Origin(Contract):
    id: Identifier
    people: Positive


class Site(Contract):
    id: Identifier
    stock_ml: Quantity
    throughput_ml_per_hour: Quantity


class Allocation(Contract):
    """Exclusive reachable origin and dedicated site during a half-open interval."""

    origin: Identifier
    site: Identifier
    start_s: Quantity
    end_s: Positive


class WaterCase(Contract):
    version: Literal["water-reference.v1"]
    horizon_s: Annotated[int, Field(gt=0, le=43200)]
    exercise_ml_per_person_hour: Positive
    origins: tuple[Origin, ...] = Field(min_length=1)
    sites: tuple[Site, ...]
    allocations: tuple[Allocation, ...]

    @model_validator(mode="after")
    def validate_allocations(self) -> Self:
        origins = {o.id for o in self.origins}
        sites = {s.id for s in self.sites}
        if len(origins) != len(self.origins) or len(sites) != len(self.sites):
            raise ValueError("duplicate origin or site")
        busy_until: dict[tuple[str, str], int] = {}
        for a in sorted(self.allocations, key=lambda a: a.start_s):
            if a.origin not in origins or a.site not in sites:
                raise ValueError("unknown allocation endpoint")
            if not a.start_s < a.end_s <= self.horizon_s:
                raise ValueError("invalid service interval")
            for key in (("origin", a.origin), ("site", a.site)):
                if a.start_s < busy_until.get(key, 0):
                    raise ValueError("overlapping exclusive allocation")
                busy_until[key] = a.end_s
        return self
