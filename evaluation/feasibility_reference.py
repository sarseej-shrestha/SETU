"""Independent checker for recorded activities. Intervals are half-open integer seconds."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Activity:
    crew: str
    start: int
    end: int
    edge: str | None = None
    draw_lot: str | None = None
    draw_ml: int = 0


def verify_trace(activities, *, horizon_s, crews, commitments, closures, stock_ml):
    """Replay crew occupancy, edge closures and physical draws from the evaluator's truth."""
    occupied = {crew: list(commitments.get(crew, ())) for crew in crews}
    remaining = dict(stock_ml)
    for step in sorted(activities, key=lambda s: (s.start, s.end, s.crew)):
        if step.crew not in occupied or not 0 <= step.start < step.end <= horizon_s:
            raise ValueError("invalid activity")
        if any(
            step.start < end and start < step.end for start, end in occupied[step.crew]
        ):
            raise ValueError("crew conflict")
        occupied[step.crew].append((step.start, step.end))
        if step.edge is not None and any(
            step.start < end and start < step.end
            for start, end in closures.get(step.edge, ())
        ):
            raise ValueError("forbidden traversal")
        if step.draw_ml < 0 or (step.draw_lot is None and step.draw_ml):
            raise ValueError("invalid draw")
        if step.draw_lot is not None:
            if (
                step.draw_lot not in remaining
                or step.draw_ml > remaining[step.draw_lot]
            ):
                raise ValueError("insufficient stock")
            remaining[step.draw_lot] -= step.draw_ml
    return remaining


def check_nonanticipativity(histories_and_decisions):
    by_history = {}
    for history, decision in histories_and_decisions:
        if history in by_history and by_history[history] != decision:
            raise ValueError("future-information leakage")
        by_history[history] = decision
