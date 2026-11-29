"""Observable planner state. No API here accepts an evaluator case or hidden truth."""

from dataclasses import dataclass


@dataclass(frozen=True, order=True)
class Observation:
    available_s: int
    inspection: str
    outcome: str

    def __post_init__(self):
        if (
            type(self.available_s) is not int
            or self.available_s < 0
            or not self.inspection
            or not self.outcome
        ):
            raise ValueError("invalid observation")


def history_at(
    received: tuple[Observation, ...], clock_s: int
) -> tuple[Observation, ...]:
    """Canonical observable history, independent of ingestion order and delivery retries."""
    visible = sorted({event for event in received if event.available_s <= clock_s})
    if len({e.inspection for e in visible}) != len(visible):
        raise ValueError("conflicting inspection result")
    return tuple(visible)
