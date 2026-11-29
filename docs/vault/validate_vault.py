"""Run with Python 3 from any directory. Pass a vault path to check a copy."""
import json
import re
import sys
from collections import Counter
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(root):
    notes = list(root.rglob("*.md"))
    names = Counter(p.stem for p in notes)
    require(all(n == 1 for n in names.values()), "ambiguous note names")
    for p in notes:
        for link in re.findall(r"\[\[([^\]]+)\]\]", p.read_text()):
            target = link.split("|")[0].split("#")[0]
            if "/" in target:
                require((root / (target + ".md")).is_file(), f"{p}: {target}")
            elif target:
                require(names[target] == 1, f"{p}: {target}")
    for p in (root / ".obsidian").glob("*.json"):
        json.loads(p.read_text())
    canvas = json.loads((root / "Delivery-Map.canvas").read_text())
    nodes = {n["id"] for n in canvas["nodes"]}
    for n in canvas["nodes"]:
        if n["type"] == "file":
            require((root / n["file"]).is_file(), n["file"])
    for e in canvas["edges"]:
        require({e["fromNode"], e["toNode"]} <= nodes, e["id"])
    tasks = {}
    branches = set()
    hours = 0
    register = []
    board = []
    for p in sorted((root / "05-Tasks").glob("*.md")):
        fields = dict(line.split(": ", 1) for line in p.read_text().split("---")[1].strip().splitlines())
        key, branch, status = (fields[k] for k in ("id", "branch", "status"))
        require(key == p.stem and key not in tasks and branch not in branches, key)
        require(status in "backlog ready in_progress review blocked done".split(), status)
        tasks[key] = json.loads(fields["dependencies"])
        branches.add(branch)
        hours += int(fields["estimated_hours"])
        if status == "done":
            require(json.loads(fields["evidence"]) and json.loads(fields["commits"]), f"{key}: completion evidence")
        register.append(f'| [[{key}]] | {status} | {fields["owner"]} | {fields["estimated_hours"]} | {branch} |')
        board.append(f'- {status} [[{key}]]')
    require(hours == 140 and len(tasks) == 22 and int(fields["estimated_hours"]) == 16, "budget: 124 + 16 + 8")
    visited = set()

    def visit(key, path):
        require(key in tasks and key not in path, f"invalid dependency: {key}")
        if key not in visited:
            for dep in tasks[key]:
                visit(dep, path | {key})
            visited.add(key)

    for key in tasks:
        visit(key, set())
    for filename, expected, prefix in [("03-Task-Register", register, "| [["), ("02-Board", board, "- ")]:
        actual = (root / "02-Delivery" / (filename + ".md")).read_text().splitlines()
        require([line for line in actual if line.startswith(prefix)] == expected, filename)


if __name__ == "__main__":
    validate(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent)
    print("Vault checks passed.")
