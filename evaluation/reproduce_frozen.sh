#!/bin/sh
set -eu
output=$(python3 -c 'import pathlib,sys;print(pathlib.Path(sys.argv[1]).resolve())' "${1:?supply an output JSON path}")
tree=$(mktemp -d)
trap 'rm -rf "$tree"' EXIT
git archive 5e01018a6125ab1dc781fe1903305ee1438fbd69 | tar -x -C "$tree"
cd "$tree"
export PYTHONPATH=services/engine/src
uv run --project services/engine --frozen python evaluation/benchmark.py --output "$output"
