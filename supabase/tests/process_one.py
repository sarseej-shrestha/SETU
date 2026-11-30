"""Provision a short-lived scoped worker login for a local browser integration check."""

import os
import sys
from subprocess import run
from uuid import UUID, uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

dsn = os.environ["SETU_ADMIN_DSN"]
assert conninfo_to_dict(dsn)["host"] == "127.0.0.1"
org = UUID(sys.argv[1])
role = "worker_" + uuid4().hex
password = uuid4().hex
with psycopg.connect(dsn, autocommit=True) as db:
    db.execute(
        sql.SQL("create role {} login password {} in role setu_solver").format(
            sql.Identifier(role), sql.Literal(password)
        )
    )
    try:
        db.execute("insert into public.ingestion_scopes values(%s,%s)", (role, org))
        worker_dsn = make_conninfo(dsn, user=role, password=password)
        cmd = [sys.executable, "-m", "setu.worker", "--once"]
        image = os.environ.get("SETU_WORKER_IMAGE")
        if image:
            worker_dsn = make_conninfo(
                worker_dsn, host="supabase_db_setu-december", port=5432
            )
            cmd = [
                "docker",
                "run",
                "--rm",
                "--network",
                "supabase_network_setu-december",
                "-e",
                "SETU_WORKER_DSN",
                image,
                "--once",
            ]
        run(cmd, check=True, env=os.environ | {"SETU_WORKER_DSN": worker_dsn})
    finally:
        db.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
