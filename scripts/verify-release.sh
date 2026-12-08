#!/bin/sh
# Run from a clean repository root. Database checks use the local development stack.
set -eu
npm ci
uv sync --project services/engine --frozen
export PYTHONPATH=services/engine/src
npm run contracts:check
uv run --project services/engine --frozen python services/engine/export_schema.py | diff - contracts/schema/water-reference.v1.json
npm test
npm run typecheck
npm run format:check
npm run build
uv run --project services/engine --frozen pytest -q evaluation
uv run --project services/engine --frozen ruff check services/engine/src supabase/tests
(cd services/engine && uv run --frozen mypy -p setu)
python3 docs/vault/validate_vault.py
python3 -m unittest discover -s docs/vault
if [ "${1:-}" = "--local-stack" ]; then
  uv run --project services/engine --frozen python supabase/tests/regional_inputs.py
  uv run --project services/engine --frozen python supabase/tests/solve_workflow.py
  uv run --project services/engine --frozen python supabase/tests/source_feeds.py
  uv run --project services/engine --frozen python supabase/tests/objective_compatibility.py
  node supabase/tests/tenant-workflow.mjs
  node supabase/tests/tenant-workflow.mjs --upgrade --regional --alternative --staging-smoke --pilot
fi
