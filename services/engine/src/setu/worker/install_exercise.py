"""Trusted local setup. Stores only the validated, explicitly labelled exercise template."""

import json
import os
import sys
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

from setu.planner.wire import PlannerInput
from setu.worker.revision import engine_revision

payload = Path(sys.argv[1]).read_text()
PlannerInput.model_validate_json(payload).case()
with psycopg.connect(os.environ["SETU_ADMIN_DSN"]) as db:
    db.execute(
        "insert into setu_private.exercise_templates values('parallel-access',%s,%s) on conflict(name) do update set engine_revision=excluded.engine_revision,planner=excluded.planner",
        (engine_revision(), Jsonb(json.loads(payload))),
    )
