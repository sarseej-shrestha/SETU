"""Restore the dedicated Supabase development DB into a newly created isolated database."""

import argparse
import hashlib
import json
import os
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import psycopg
from archive_replay import replay
from psycopg import sql
from psycopg.conninfo import make_conninfo
from setu.worker.revision import engine_revision

parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
config = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert config["API_URL"] == "http://127.0.0.1:54321"
container = "supabase_db_setu-december"
name = "setu_restore_" + uuid4().hex
archive = Path.home() / ".local" / "share" / "setu" / "recovery" / (name + ".dump")
archive.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
tables = [
    "organizations",
    "memberships",
    "incidents",
    "field_reports",
    "recovery_tasks",
    "observation_context",
    "stock_reservations",
    "resource_reservations",
    "incident_revisions",
    "evidence",
    "source_items",
    "source_payloads",
    "solve_runs",
    "assignments",
    "stock_lots",
    "handovers",
    "audit_events",
    "idempotency_requests",
]


def counts(connection):
    return {
        t: connection.execute(
            sql.SQL("select count(*) from public.{}").format(sql.Identifier(t))
        ).fetchone()[0]
        for t in tables
    }


def pg(*command, **options):
    return subprocess.run(
        ["docker", "exec", "-i", container, *command], check=True, **options
    )


with psycopg.connect(config["DB_URL"], autocommit=True) as base:
    if base.execute("select count(*) from storage.objects").fetchone()[0]:
        raise RuntimeError(
            "External storage objects require an artifact copy before this drill"
        )
    with base.transaction():
        base.execute("set transaction isolation level repeatable read, read only")
        snap, cutoff = base.execute(
            "select pg_export_snapshot(),transaction_timestamp()"
        ).fetchone()
        expected = counts(base)
        descriptor = os.open(archive, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "wb") as stream:
            pg(
                "pg_dump",
                "-U",
                "supabase_admin",
                "-d",
                "postgres",
                "-Fc",
                "--snapshot=" + snap,
                stdout=stream,
            )
    start = time.monotonic()
    pg("createdb", "-U", "supabase_admin", "-T", "template0", name)
    with archive.open("rb") as stream:
        pg(
            "pg_restore",
            "-U",
            "supabase_admin",
            "--exit-on-error",
            "-d",
            name,
            stdin=stream,
            stdout=subprocess.DEVNULL,
        )
    with psycopg.connect(make_conninfo(config["DB_URL"], dbname=name)) as restored:
        assert counts(restored) == expected
        assert (
            restored.execute(
                "select count(*) from public.source_payloads where hash<>encode(extensions.digest(body,'sha256'),'hex')"
            ).fetchone()[0]
            == 0
        )
        assert (
            restored.execute(
                "select count(*) from public.handovers where document->>'version'<>'handover.v1'"
            ).fetchone()[0]
            == 0
        )
        for (summary,) in restored.execute(
            "select after_action from public.incidents where after_action is not null"
        ):
            assert summary["schema"] == "setu.after-action.v1"
            assert all(task["status"] == "resolved" for task in summary["assessments"])
        row = restored.execute(
            "select snapshot,result,input_hash from public.solve_runs where snapshot->>'engine_revision'=%s and result->>'status'='complete_within_declared_space' limit 1",
            (engine_revision(),),
        ).fetchone()
        if not row:
            raise RuntimeError(
                "Restore has no complete run compatible with the installed engine"
            )
        snap, result, input_hash = row
        reproduced = replay(snap, input_hash)
        assert reproduced == result
        # RLS policies, foreign keys and reservation exclusion constraint must be restored.
        constraints = restored.execute(
            "select count(*) from pg_constraint where conrelid='public.resource_reservations'::regclass and contype='x'"
        ).fetchone()[0]
        assert constraints == 1
        assert restored.execute(
            "select relrowsecurity from pg_class where oid='public.incidents'::regclass"
        ).fetchone()[0]
    elapsed = time.monotonic() - start
    later = counts(base)
    changes = {key: later[key] - expected[key] for key in tables}
with archive.open("rb") as stream:
    digest = hashlib.file_digest(stream, "sha256").hexdigest()
report = {
    "cutoff": cutoff.isoformat(),
    "restore_validation_seconds": elapsed,
    "snapshot_age_at_validation_seconds": (datetime.now(UTC) - cutoff).total_seconds(),
    "source_row_count_delta_since_snapshot": changes,
    "archive_sha256": digest,
    "archive_bytes": archive.stat().st_size,
    "isolated_database": name,
    "restored_rows": expected,
    "engine_digest": engine_revision(),
    "replay_status": reproduced["status"],
    "evaluated": reproduced["evaluated"],
    "scope": "Isolated database on the same local PostgreSQL cluster, using its existing Supabase and worker roles. No externally stored objects in this drill.",
}
args.output.write_text(json.dumps(report, indent=2) + "\n")
print(
    "Restored and replayed",
    expected["solve_runs"],
    "saved runs present;",
    round(elapsed, 3),
    "seconds to validate. Archive",
    archive,
)
