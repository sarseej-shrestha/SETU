"""Read one planner request from stdin and write a deterministic JSON result."""

import json
import sys

from .wire import run

print(json.dumps(run(sys.stdin.read()), default=str, sort_keys=True))
