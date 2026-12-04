"""Exercise a real IPv4 session pooler and capped worker against the local release DB.

Requires Docker, the migrated supabase_db_setu-december with a Robert exercise run,
and the candidate AMD64 worker image. All test principals and containers are unique.
"""

import os
import secrets
import subprocess
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path
from uuid import uuid4

import psycopg

DB = "supabase_db_setu-december"
NETWORK = "supabase_network_setu-december"
IMAGE = os.environ["SETU_TEST_WORKER_IMAGE"]
suffix = uuid4().hex[:12]
meta, pool = "setu-meta-" + suffix, "setu-pool-" + suffix
role, password = "solver_" + suffix, secrets.token_hex(24)
org, incident = uuid4(), uuid4()


def docker(*args, stdin=None, env=None):
    return subprocess.check_output(
        ["docker", *args], text=True, input=stdin, env=os.environ | (env or {})
    ).strip()


def sql(statement):
    return docker(
        "exec",
        "-i",
        DB,
        "psql",
        "-XqAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        stdin=statement,
    )


def container(stack, name, *args, env=None):
    docker("run", "-d", "--name", name, "--network", NETWORK, *args, env=env)
    stack.callback(docker, "rm", "-fv", name)


def wait(check):
    for _ in range(150):
        if check():
            return
        time.sleep(0.5)
    raise RuntimeError("Local session qualification timed out")


with ExitStack() as stack:
    revision = docker(
        "run",
        "--rm",
        "--platform",
        "linux/amd64",
        "--entrypoint",
        "/srv/setu/.venv/bin/python",
        IMAGE,
        "-c",
        "from setu.worker.revision import engine_revision;print(engine_revision())",
    )
    assert len(revision) == 64 and all(c in "0123456789abcdef" for c in revision)
    selection = f"snapshot->'planner'->>'district'='robert-exercise.v1' and snapshot->>'engine_revision'='{revision}' and jsonb_array_length(result->'alternatives')>0"
    assert sql(f"select exists(select from public.solve_runs where {selection})") == "t"
    sql(f"""begin;
    create role {role} login password '{password}' in role setu_solver;
    insert into public.organizations values('{org}','Local pooler test');
    insert into public.ingestion_scopes values('{role}','{org}');
    insert into public.incidents(organization_id,id,title,timezone,mode)
      values('{org}','{incident}','Pooler test','UTC','exercise');
    insert into public.incident_revisions values('{org}','{incident}',1,now(),'created');
    insert into public.solve_jobs(organization_id,incident_id,input_revision,snapshot,correlation_id,status)
      select '{org}','{incident}',1,snapshot,gen_random_uuid(),'queued' from public.solve_runs
      where {selection} order by id limit 1;
    commit;""")
    stack.callback(
        sql,
        "begin;"
        + "".join(
            f"delete from public.{table} where organization_id='{org}';"
            for table in (
                "solve_runs",
                "solve_jobs",
                "incident_revisions",
                "incidents",
                "ingestion_scopes",
            )
        )
        + f"delete from public.organizations where id='{org}';drop role {role};commit;",
    )
    container(
        stack,
        meta,
        "-e",
        "POSTGRES_PASSWORD",
        "postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73",
        env={"POSTGRES_PASSWORD": password},
    )
    wait(
        lambda: (
            subprocess.run(
                ["docker", "exec", meta, "pg_isready", "-U", "postgres"],
                check=False,
                capture_output=True,
            ).returncode
            == 0
        )
    )
    docker("exec", meta, "psql", "-U", "postgres", "-c", "create schema _supavisor")
    temp = Path(stack.enter_context(tempfile.TemporaryDirectory()))
    cert, key = temp / "pool.pem", temp / "pool.key"
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "1",
            "-subj",
            f"/CN={pool}",
            "-addext",
            f"subjectAltName=DNS:{pool},IP:127.0.0.1",
            "-keyout",
            str(key),
            "-out",
            str(cert),
        ],
        check=True,
        capture_output=True,
    )
    config = temp / "tenant.exs"
    config.write_text(f"""
    {{:ok, _}} = Application.ensure_all_started(:supavisor)
    {{:ok, _}} = Supavisor.Tenants.create_tenant(%{{
      "external_id" => "{suffix}", "db_database" => "postgres", "db_host" => "{DB}", "db_port" => 5432,
      "default_parameter_status" => %{{"server_version" => "17.0"}}, "require_user" => true,
      "users" => [%{{"db_user" => "{role}", "db_password" => System.fetch_env!("TEST_PASSWORD"),
                 "pool_size" => 3, "mode_type" => "session"}}]
    }})
    """)
    env = {
        "TEST_PASSWORD": password,
        "DATABASE_URL": f"ecto://postgres:{password}@{meta}:5432/postgres",
        "SECRET_KEY_BASE": secrets.token_hex(64),
        "VAULT_ENC_KEY": secrets.token_hex(16),
        "API_JWT_SECRET": secrets.token_hex(32),
        "METRICS_JWT_SECRET": secrets.token_hex(32),
        "REGION": "local",
        "GLOBAL_DOWNSTREAM_CERT_PATH": "/tmp/pool.pem",
        "GLOBAL_DOWNSTREAM_KEY_PATH": "/tmp/pool.key",
        "ERL_AFLAGS": "+S 2:2",
        "PORT": "4000",
    }
    flags = [v for k in env for v in ("-e", k)]
    container(
        stack,
        pool,
        *flags,
        "-p",
        "127.0.0.1::5432",
        "-v",
        f"{config}:/tmp/tenant.exs:ro",
        "-v",
        f"{cert}:/tmp/pool.pem:ro",
        "-v",
        f"{key}:/tmp/pool.key:ro",
        "supabase/supavisor:2.10.2@sha256:f3b520dbbb6cac7963d82a59c853346e69d0fe1d1900128cfe104a1a0b0832cf",
        "/bin/sh",
        "-ec",
        '/app/bin/migrate && /app/bin/supavisor eval "$(cat /tmp/tenant.exs)" && exec /app/bin/server',
        env=env,
    )
    port = docker("port", pool, "5432/tcp").rsplit(":", 1)[1]

    def connect():
        return psycopg.connect(
            host="127.0.0.1",
            port=port,
            user=f"{role}.{suffix}",
            password=password,
            dbname="postgres",
            sslmode="verify-full",
            sslrootcert=str(cert),
            connect_timeout=2,
            autocommit=True,
        )

    def ready():
        try:
            with connect():
                return True
        except psycopg.OperationalError:
            return False

    wait(ready)
    with connect() as first, connect() as second:
        lock = org.int % (2**63)
        assert first.execute("select session_user").fetchone()[0] == role
        assert first.execute("select pg_try_advisory_lock(%s)", (lock,)).fetchone()[0]
        assert not second.execute(
            "select pg_try_advisory_lock(%s)", (lock,)
        ).fetchone()[0]
        assert (
            first.execute("select %s::integer", (7,), prepare=True).fetchone()[0] == 7
        )
        assert first.execute("select pg_advisory_unlock(%s)", (lock,)).fetchone()[0]
        assert second.execute("select pg_try_advisory_lock(%s)", (lock,)).fetchone()[0]
    worker = "setu-cap-" + suffix
    container(
        stack,
        worker,
        "--platform",
        "linux/amd64",
        "--cpus",
        "0.5",
        "--memory",
        "512000000",
        "--memory-swap",
        "512000000",
        "-e",
        "SETU_WORKER_DSN",
        "-v",
        f"{cert}:/etc/secrets/db-ca.pem:ro",
        IMAGE,
        env={
            "SETU_WORKER_DSN": f"postgresql://{role}.{suffix}:{password}@{pool}:5432/postgres?sslmode=verify-full&sslrootcert=/etc/secrets/db-ca.pem"
        },
    )
    wait(
        lambda: (
            sql(f"select status from public.solve_jobs where organization_id='{org}'")
            == "complete"
        )
    )
    assert (
        sql(
            f"select exists(select from public.solve_runs where organization_id='{org}' and jsonb_array_length(result->'alternatives')>0)"
        )
        == "t"
    )
    peak = docker("exec", worker, "cat", "/sys/fs/cgroup/memory.peak")
    print(
        f"IPv4 session role, advisory lock exclusion and release, prepared query and regional lease publication passed. Worker cgroup peak {peak} bytes."
    )
