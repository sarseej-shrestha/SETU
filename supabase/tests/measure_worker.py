"""Time real local Auth → review → snapshot → persistent worker → ranked result."""

import argparse
import json
import math
import os
import platform
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

p = argparse.ArgumentParser()
p.add_argument("--output", type=Path, required=True)
p.add_argument("--trials", type=int, default=24)
p.add_argument(
    "--envelope",
    action="store_true",
    help="Use the isolated qualification stack at port 56321",
)
p.add_argument("--stack-config", type=Path)
args = p.parse_args()
cfg = (
    json.loads(args.stack_config.read_text())
    if args.stack_config
    else json.loads(
        subprocess.check_output(
            [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
            stderr=subprocess.DEVNULL,
        )
    )
)
assert cfg["API_URL"] == (
    "http://127.0.0.1:56321" if args.envelope else "http://127.0.0.1:54321"
)
org = uuid4()
role = "perf_" + org.hex
password = uuid4().hex
email = org.hex + "@example.test"
url = cfg["API_URL"]
with (
    httpx.Client(base_url=url, timeout=20) as http,
    psycopg.connect(cfg["DB_URL"], autocommit=True) as db,
):
    r = http.post(
        "/auth/v1/admin/users",
        headers={
            "apikey": cfg["SERVICE_ROLE_KEY"],
            "Authorization": "Bearer " + cfg["SERVICE_ROLE_KEY"],
        },
        json={"email": email, "password": password, "email_confirm": True},
    )
    r.raise_for_status()
    user = r.json()["id"]
    r = http.post(
        "/auth/v1/token?grant_type=password",
        headers={"apikey": cfg["PUBLISHABLE_KEY"]},
        json={"email": email, "password": password},
    )
    r.raise_for_status()
    http.headers.update(
        {
            "apikey": cfg["PUBLISHABLE_KEY"],
            "Authorization": "Bearer " + r.json()["access_token"],
        }
    )
    db.execute(
        "insert into public.organizations values(%s,'Local worker measurement')", (org,)
    )
    db.execute(
        "insert into public.memberships values(%s,%s,'coordinator')", (org, user)
    )
    db.execute(
        sql.SQL("create role {} login password {} in role setu_solver").format(
            sql.Identifier(role), sql.Literal(password)
        )
    )
    db.execute("insert into public.ingestion_scopes values(%s,%s)", (role, org))
    subprocess.run(
        [
            sys.executable,
            "-m",
            "setu.worker.install_exercise",
            "tests/fixtures/reference/parallel-access.json",
        ],
        env=os.environ | {"SETU_ADMIN_DSN": cfg["DB_URL"]},
        check=True,
    )
    if args.envelope:
        from psycopg.types.json import Jsonb
        from workload_probe import workload

        payload = workload()
        db.execute(
            "update setu_private.exercise_templates set planner=%s where name='parallel-access'",
            (Jsonb(payload),),
        )
    proc = subprocess.Popen(
        [sys.executable, "-m", "setu.worker"],
        env=os.environ
        | {
            "SETU_WORKER_DSN": make_conninfo(
                cfg["DB_URL"], user=role, password=password
            )
        },
    )

    def rpc(name, body):
        r = http.post(
            "/rest/v1/rpc/" + name,
            json={"org": str(org), "request": str(uuid4()), **body},
        )
        assert r.is_success, r.text
        return r.json()

    rows = []
    try:
        for i in range(args.trials):
            incident = rpc(
                "create_incident",
                {"title": "Latency trial", "timezone": "UTC", "mode": "exercise"},
            )["id"]
            report = rpc(
                "submit_report",
                {
                    "incident": incident,
                    "description": "Observed exercise crossing",
                    "observed_at": None,
                },
            )
            reviewed = rpc(
                "review_evidence",
                {
                    "incident": incident,
                    "evidence": report["report_id"],
                    "expected": report["revision"],
                    "decision": "accepted",
                    "reason": "Controlled exercise",
                },
            )
            accepted = time.perf_counter()
            prepared = rpc(
                "prepare_exercise",
                {"incident": incident, "expected": reviewed["revision"]},
            )
            requested = time.perf_counter()
            job = rpc(
                "compare_policies",
                {
                    "incident": incident,
                    "expected": prepared["revision"],
                    "coverage_bp": 9000 + i % 1000,
                    "deadline": 21600 if args.envelope else 40,
                    "crew_ids": ["a", "b"],
                },
            )["job_id"]
            while True:
                r = http.get(
                    "/rest/v1/solve_runs",
                    params={"job_id": "eq." + job, "select": "result"},
                )
                r.raise_for_status()
                if r.json():
                    break
                if proc.poll() is not None or time.perf_counter() - requested > 20:
                    raise RuntimeError("worker failed or timed out")
                time.sleep(0.03)
            ranked = time.perf_counter()
            result = r.json()[0]["result"]
            assert result["alternatives"]
            queued = db.execute(
                "select extract(epoch from (lease_expires - interval '30 seconds' - due_at)), attempts from public.solve_jobs where id=%s",
                (job,),
            ).fetchone()
            assert queued and queued[1] == 1
            rows.append(
                {
                    "index": i,
                    "queue_seconds": float(queued[0]),
                    "status": result["status"],
                    "policies": result["evaluated"],
                    "solve_seconds": ranked - requested,
                    "accepted_to_ranked_seconds": ranked - accepted,
                }
            )
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        db.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
meta = {
    "percentile": "nearest rank, ceil(0.95*n), one sequential request at a time",
    "conditions": "Fresh worker process started before first incident, subsequent requests warm. Database and OS caches warm. No concurrent load.",
    "hardware": subprocess.check_output(
        ["sysctl", "-n", "machdep.cpu.brand_string"], text=True
    ).strip()
    if platform.system() == "Darwin"
    else platform.processor(),
    "scope": "12 hours, six responses, one inspection, two crews, three access groups, eight worlds, eight candidate routes on the first OD, four observation labels"
    if args.envelope
    else "Local two-crew, two-scenario water exercise. Includes persistent-worker polling and authenticated result read. No operator think time. Distinct near-identical incidents.",
    "machine": platform.machine(),
    "python": platform.python_version(),
    "trials": len(rows),
    "rows": rows,
}
for field in ("solve_seconds", "accepted_to_ranked_seconds", "queue_seconds"):
    meta["p95_" + field] = sorted(r[field] for r in rows)[
        math.ceil(0.95 * len(rows)) - 1
    ]
args.output.write_text(json.dumps(meta, indent=2) + "\n")
print({k: v for k, v in meta.items() if k != "rows"})
