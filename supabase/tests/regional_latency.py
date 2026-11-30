"""Run the hosted-compatible timing harness against a scoped local Docker worker."""

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--image", default="setu-worker:robert-local")
a = parser.parse_args()
cfg = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert cfg["API_URL"] == "http://127.0.0.1:54321"
org = str(uuid4())
role = "regional_" + uuid4().hex
password = uuid4().hex
email = org + "@example.test"
headers = {
    "apikey": cfg["SERVICE_ROLE_KEY"],
    "Authorization": "Bearer " + cfg["SERVICE_ROLE_KEY"],
}
user = httpx.post(
    cfg["API_URL"] + "/auth/v1/admin/users",
    headers=headers,
    json={"email": email, "password": password, "email_confirm": True},
)
user.raise_for_status()
with psycopg.connect(cfg["DB_URL"], autocommit=True) as db:
    db.execute(
        "insert into public.organizations values(%s,'Regional exercise qualification')",
        (org,),
    )
    db.execute(
        "insert into public.memberships values(%s,%s,'coordinator')",
        (org, user.json()["id"]),
    )
    db.execute(
        sql.SQL("create role {} login password {} in role setu_solver").format(
            sql.Identifier(role), sql.Literal(password)
        )
    )
    db.execute("insert into public.ingestion_scopes values(%s,%s)", (role, org))
    env = os.environ | {
        "SETU_ADMIN_DSN": cfg["DB_URL"],
        "SETU_WORKER_DSN": make_conninfo(
            cfg["DB_URL"],
            user=role,
            password=password,
            host="supabase_db_setu-december",
            port=5432,
        ),
    }
    subprocess.run(
        [sys.executable, "regions/robert-v1/package.py", "--install"],
        env=env,
        check=True,
    )
    container = subprocess.check_output(
        [
            "docker",
            "run",
            "-d",
            "--network",
            "supabase_network_setu-december",
            "-e",
            "SETU_WORKER_DSN",
            a.image,
        ],
        env=env,
        text=True,
    ).strip()
    try:
        for _ in range(30):
            if (
                subprocess.check_output(
                    [
                        "docker",
                        "inspect",
                        "--format",
                        "{{.State.Health.Status}}",
                        container,
                    ],
                    text=True,
                ).strip()
                == "healthy"
            ):
                break
            time.sleep(1)
        else:
            raise RuntimeError("worker failed health check")
        subprocess.run(
            [
                sys.executable,
                "scripts/regional-latency.py",
                "--environment",
                "local",
                "--output",
                str(a.output),
            ],
            check=True,
            env=os.environ
            | {
                "SETU_EXERCISE_URL": cfg["API_URL"],
                "SETU_EXERCISE_PUBLIC_KEY": cfg["PUBLISHABLE_KEY"],
                "SETU_EXERCISE_ORG": org,
                "SETU_EXERCISE_EMAIL": email,
                "SETU_EXERCISE_PASSWORD": password,
            },
        )
        subprocess.run(
            [
                "docker",
                "exec",
                "-i",
                "supabase_db_setu-december",
                "psql",
                "-U",
                "postgres",
                "-v",
                "ON_ERROR_STOP=1",
                "-v",
                "org=" + org,
            ],
            input=Path("supabase/tests/monitor_exercise.sql").read_bytes(),
            check=True,
        )
    finally:
        subprocess.run(
            ["docker", "rm", "-f", container], check=True, stdout=subprocess.DEVNULL
        )
        db.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
