"""Load the replay convention implemented by the archived engine checkout."""

import hashlib
import json
from importlib.util import find_spec


def replay(snapshot, input_hash):
    if find_spec("setu.worker.decision"):
        from setu.worker.decision import solve_snapshot

        return solve_snapshot(snapshot, input_hash)
    if (
        snapshot.get("decision_contract")
        or snapshot.get("objective_version", "water.v1") != "water.v1"
    ):
        raise ValueError("Archived runtime lacks this objective contract")
    from setu.planner.wire import run

    result = json.loads(json.dumps(run(json.dumps(snapshot["planner"])), default=str))
    for candidate in result["alternatives"]:
        content = json.dumps(candidate, sort_keys=True, separators=(",", ":")).encode()
        candidate["policy_hash"] = hashlib.sha256(content).hexdigest()
    return result
