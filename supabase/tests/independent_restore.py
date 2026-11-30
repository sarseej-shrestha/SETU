"""Verify an existing hashed backup in a separately provisioned local Supabase cluster."""

import argparse
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from setu.planner.wire import run
from setu.worker.revision import engine_revision

p = argparse.ArgumentParser()
p.add_argument("stack", type=Path)
p.add_argument("report", type=Path)
p.add_argument("output", type=Path)
args = p.parse_args()
project = (args.stack / "project").read_text().strip()
assert re.fullmatch(r"setu-quality-[a-z0-9]+", project)
cfg = json.loads((args.stack / "config.private").read_text())
assert cfg["API_URL"] == "http://127.0.0.1:56321"
receipt = json.loads(args.report.read_text())
assert re.fullmatch(r"setu_restore_[a-f0-9]{32}", receipt["isolated_database"])
assert receipt["engine_digest"] == engine_revision()
archive = (
    Path.home()
    / ".local/share/setu/recovery"
    / (receipt["isolated_database"] + ".dump")
)


def volume(container):
    mounts = json.loads(
        subprocess.check_output(
            ["docker", "inspect", "-f", "{{json .Mounts}}", container]
        )
    )
    return next(
        m["Source"] for m in mounts if m["Destination"] == "/var/lib/postgresql/data"
    )


dest = "supabase_db_" + project
assert volume(dest) != volume("supabase_db_setu-december")
name = "setu_restore_" + uuid4().hex
clock = time.monotonic()
with archive.open("rb") as f:
    assert hashlib.file_digest(f, "sha256").hexdigest() == receipt["archive_sha256"]
    f.seek(0)
    subprocess.run(
        [
            "docker",
            "exec",
            dest,
            "createdb",
            "-U",
            "supabase_admin",
            "-T",
            "template0",
            name,
        ],
        check=True,
    )
    subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            dest,
            "pg_restore",
            "--exit-on-error",
            "-U",
            "supabase_admin",
            "-d",
            name,
        ],
        stdin=f,
        check=True,
    )
with psycopg.connect(make_conninfo(cfg["DB_URL"], dbname=name)) as db:
    for table, n in receipt["restored_rows"].items():
        assert (
            db.execute(
                sql.SQL("select count(*) from public.{}").format(sql.Identifier(table))
            ).fetchone()[0]
            == n
        )
    migrations = [
        r[0]
        for r in db.execute(
            "select version from supabase_migrations.schema_migrations order by version"
        )
    ]
    assert migrations == sorted(
        p.name.split("_")[0] for p in Path("supabase/migrations").glob("*.sql")
    )
    assert not db.execute("select 1 from storage.objects limit 1").fetchone()
    assert not db.execute(
        "select 1 from public.source_payloads where hash<>encode(extensions.digest(body,'sha256'),'hex') limit 1"
    ).fetchone()
    replayed = 0
    for snap, result in db.execute(
        "select snapshot,result from public.solve_runs where snapshot->>'engine_revision'=%s and result->>'status'='complete_within_declared_space'",
        (engine_revision(),),
    ):
        for policy in result["alternatives"]:
            h = policy.pop("policy_hash")
            assert (
                h
                == hashlib.sha256(
                    json.dumps(policy, sort_keys=True, separators=(",", ":")).encode()
                ).hexdigest()
            )
        assert (
            json.loads(json.dumps(run(json.dumps(snap["planner"])), default=str))
            == result
        )
        replayed += 1
    assert replayed
args.output.write_text(
    json.dumps(
        {
            "project": project,
            "isolated_database": name,
            "archive_sha256": receipt["archive_sha256"],
            "source_cutoff": receipt["cutoff"],
            "engine_digest": engine_revision(),
            "migrations": migrations,
            "verified_rows": receipt["restored_rows"],
            "replayed": replayed,
            "restore_validation_seconds": time.monotonic() - clock,
            "separate_database_volumes": True,
        },
        indent=2,
    )
    + "\n"
)
