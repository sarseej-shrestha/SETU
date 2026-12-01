"""Reconstruct exactly the selected objective and bind each checked policy to its inputs."""

import hashlib
import json

from setu.planner.wire import run


def solve_snapshot(snapshot, input_hash):
    objective = snapshot.get("objective_version", "water.v1")
    if objective not in ("water.v1", "water.leximax.v2"):
        raise ValueError("unsupported objective")
    if objective != "water.v1" and snapshot.get("data_mode") != "exercise":
        raise ValueError("exercise objective required")
    payload = json.dumps(snapshot["planner"])
    result = (
        run(payload) if objective == "water.v1" else run(payload, objective=objective)
    )
    result = json.loads(json.dumps(result, default=str))
    if snapshot.get("decision_contract") == "decision.v1":
        if not isinstance(input_hash, str) or len(input_hash) != 64:
            raise ValueError("missing snapshot hash")
        binding = {
            k: snapshot[k]
            for k in (
                "objective_version",
                "input_revision",
                "engine_revision",
                "data_mode",
            )
        }
        binding["input_hash"] = input_hash
        result["decision"] = binding
        for candidate in result["alternatives"]:
            candidate["decision"] = binding
    for candidate in result["alternatives"]:
        content = json.dumps(candidate, sort_keys=True, separators=(",", ":")).encode()
        candidate["policy_hash"] = hashlib.sha256(content).hexdigest()
    return result
