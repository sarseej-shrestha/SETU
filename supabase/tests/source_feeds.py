"""Live opt-in source checks against this project's isolated local database."""

import json
import os
import subprocess
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from setu.ingestion.feeds import Collector

config = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert config["API_URL"] == "http://127.0.0.1:54321"
org, other = uuid4(), uuid4()
role = "feed_test_" + org.hex
password = uuid4().hex
with psycopg.connect(config["DB_URL"], autocommit=True) as admin:
    admin.execute(
        sql.SQL("create role {} login password {} in role setu_ingestor").format(
            sql.Identifier(role), sql.Literal(password)
        )
    )
    for key in (org, other):
        admin.execute(
            "insert into public.organizations values(%s,'Feed verification')", (key,)
        )
    admin.execute("insert into public.ingestion_scopes values(%s,%s)", (role, org))
try:
    with (
        psycopg.connect(
            make_conninfo(config["DB_URL"], user=role, password=password),
            autocommit=True,
        ) as db,
        httpx.Client(timeout=20, follow_redirects=True) as http,
    ):
        c = Collector(db, http, org)
        name = "GDACS/historical"

        def gdacs():
            c.gdacs(name, "2023-10-10", "2023-10-11", "historical", page_size=5)

        c.collect(name, gdacs)

        def count():
            return db.execute(
                "select count(*) from public.source_items where feed=%s", (name,)
            ).fetchone()[0]

        before = count()
        assert before > 5
        c.collect(name, gdacs)
        assert count() == before
        c.collect("NWPS/ROBL1", lambda: c.nwps("NWPS/ROBL1", "ROBL1"))
        rows = db.execute(
            "select item_key,detail->>'count' from public.source_items where feed='NWPS/ROBL1'"
        ).fetchall()
        assert any(k.endswith("/forecast") and int(n) > 0 for k, n in rows)
        try:
            c.collect(
                name,
                lambda: (_ for _ in ()).throw(ValueError("controlled source failure")),
            )
        except ValueError:
            pass
        assert count() == before
        success, failure = db.execute(
            "select last_success,failure from public.source_health where feed=%s",
            (name,),
        ).fetchone()
        assert success and failure == "ValueError"
        try:
            db.execute(
                "insert into public.source_health values(%s,'forbidden',now(),null,null)",
                (other,),
            )
        except psycopg.errors.InsufficientPrivilege:
            pass
        else:
            raise AssertionError("cross-tenant write accepted")
        print(
            "Verified",
            before,
            "GDACS revisions, idempotent pagination, NWPS series",
            rows,
            "and last-valid retention under failure.",
        )
finally:
    with psycopg.connect(config["DB_URL"], autocommit=True) as admin:
        admin.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
