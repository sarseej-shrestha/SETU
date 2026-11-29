"""Exact capacity-supported service integral over supplied reachable intervals."""

from fractions import Fraction

from setu.contracts.water import WaterCase


def unmet_people_hours(case: WaterCase) -> Fraction:
    demand = {o.id: o.people for o in case.origins}
    stock = {s.id: Fraction(s.stock_ml) for s in case.sites}
    throughput = {s.id: s.throughput_ml_per_hour for s in case.sites}
    rate = case.exercise_ml_per_person_hour
    unmet = Fraction(sum(demand.values()) * case.horizon_s, 3600)
    for allocation in sorted(case.allocations, key=lambda a: a.start_s):
        duration = Fraction(allocation.end_s - allocation.start_s, 3600)
        flow = min(throughput[allocation.site], demand[allocation.origin] * rate)
        drawn = min(stock[allocation.site], flow * duration)
        stock[allocation.site] -= drawn
        unmet -= drawn / rate
    return unmet
