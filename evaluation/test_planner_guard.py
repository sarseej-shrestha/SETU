from dataclasses import replace

import pytest
from setu.planner.policies import solve
from setu.planner.verify import verify_commands
from test_policies import case


def test_mutated_commands_rejected():
    c = case()
    best = solve(c).alternatives[0]
    response = dict(best.branches)["east"][0]
    base = best.initial

    def check(command, world=c.worlds[0]):
        verify_commands(
            c.menu, world, base + (command,), initial_count=1, epoch_s=base[0].finish_s
        )

    check(response)
    with pytest.raises(ValueError, match="forbidden traversal"):
        check(response, c.worlds[1])
    with pytest.raises(ValueError, match="loading"):
        check(replace(response, load_ml=1))
    with pytest.raises(ValueError, match="crew conflict"):
        check(replace(response, crew=base[0].crew, start_s=0))
