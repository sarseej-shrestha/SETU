"""Provision a short-lived scoped worker login for a local browser integration check."""

import os
import sys
from pathlib import Path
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
        run(
            [sys.executable, "-m", "setu.worker", "--once"],
            check=True,
            env=os.environ
            | {"SETU_WORKER_DSN": make_conninfo(dsn, user=role, password=password)},
        )
    finally:
        db.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
