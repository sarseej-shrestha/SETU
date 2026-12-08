from setu.demo.__main__ import WakeBudget


def test_worker_limits_database_attempts_per_sliding_minute():
    budget = WakeBudget(limit=2)
    assert budget.allow(0)
    assert budget.allow(10)
    assert not budget.allow(59.99)
    assert budget.allow(60)
    assert not budget.allow(69)
    assert budget.allow(70)
