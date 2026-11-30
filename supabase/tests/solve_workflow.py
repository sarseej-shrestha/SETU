"""Run the trusted exercise through real Auth, PostgREST, leased worker and reservations."""

import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.types.json import Jsonb
from setu.worker.__main__ import process

ROOT = Path(__file__).resolve().parents[2]
cfg = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert cfg["API_URL"] == "http://127.0.0.1:54321"
org, incident, lot = [uuid4() for _ in range(3)]
password = uuid4().hex
email = org.hex + "@example.test"
role = "solver_" + org.hex
url = cfg["API_URL"]
admin_key = cfg["SERVICE_ROLE_KEY"]
user = httpx.post(
    url + "/auth/v1/admin/users",
    headers={"apikey": admin_key, "Authorization": "Bearer " + admin_key},
    json={"email": email, "password": password, "email_confirm": True},
)
user.raise_for_status()
user_id = user.json()["id"]
token = httpx.post(
    url + "/auth/v1/token?grant_type=password",
    headers={"apikey": cfg["PUBLISHABLE_KEY"]},
    json={"email": email, "password": password},
).json()["access_token"]
headers = {"apikey": cfg["PUBLISHABLE_KEY"], "Authorization": "Bearer " + token}
planner = json.loads(
    (ROOT / "tests/fixtures/reference/parallel-access.json").read_text()
)
now = datetime.now(UTC)
resources = {c["id"]: str(uuid4()) for c in planner["crews"]}
snapshot = {
    "engine_revision": "exercise-verified",
    "planning_clock": now.isoformat(),
    "valid_until": (now + timedelta(hours=1)).isoformat(),
    "resource_bindings": resources,
    "lot_id": str(lot),
    "planner": planner,
}
with psycopg.connect(cfg["DB_URL"], autocommit=True) as admin:
    admin.execute(
        sql.SQL("create role {} login password {} in role setu_solver").format(
            sql.Identifier(role), sql.Literal(password)
        )
    )
    admin.execute(
        "insert into public.organizations values(%s,'Solve verification')", (org,)
    )
    admin.execute(
        "insert into public.memberships values(%s,%s,'coordinator')", (org, user_id)
    )
    admin.execute("insert into public.ingestion_scopes values(%s,%s)", (role, org))
    admin.execute(
        "insert into public.incidents(organization_id,id,title,timezone,mode) values(%s,%s,'Contingent exercise','UTC','exercise')",
        (org, incident),
    )
    admin.execute(
        "insert into public.incident_revisions values(%s,%s,1,now(),'created')",
        (org, incident),
    )
    admin.execute(
        "insert into public.planning_inputs values(%s,%s,1,%s)",
        (org, incident, Jsonb(snapshot)),
    )
    for crew in planner["crews"]:
        admin.execute(
            "insert into public.resources values(%s,%s,%s,%s)",
            (
                org,
                incident,
                resources[crew["id"]],
                Jsonb({"crew": crew, "assignee": user_id}),
            ),
        )
    admin.execute(
        "insert into public.stock_lots values(%s,%s,%s,100)", (org, incident, lot)
    )


def rpc(name, body):
    return httpx.post(
        url + "/rest/v1/rpc/" + name,
        headers=headers,
        json={"org": str(org), "incident": str(incident), **body},
    )


def success(r):
    assert r.is_success, r.text
    return r.json()


try:
    with (
        psycopg.connect(
            make_conninfo(cfg["DB_URL"], user=role, password=password), autocommit=True
        ) as worker,
        psycopg.connect(cfg["DB_URL"], autocommit=True) as admin,
    ):
        obsolete = success(
            rpc("request_solve", {"expected": 1, "request": str(uuid4())})
        )["job_id"]
        old = worker.execute("select public.claim_solve()").fetchone()[0]
        job = success(rpc("request_solve", {"expected": 1, "request": str(uuid4())}))[
            "job_id"
        ]
        assert (
            worker.execute(
                "select public.finish_solve(%s,%s,%s,%s,%s)",
                (
                    org,
                    incident,
                    obsolete,
                    old["lease_token"],
                    Jsonb({"status": "invalid_input"}),
                ),
            ).fetchone()[0]
            is None
        )
        assert (
            admin.execute(
                "select status from public.solve_jobs where id=%s", (obsolete,)
            ).fetchone()[0]
            == "dead"
        )
        first = worker.execute("select public.claim_solve()").fetchone()[0]
        admin.execute(
            "update public.solve_jobs set lease_expires=now()-interval '1 second' where id=%s",
            (job,),
        )
        assert process(worker, "exercise-verified")
        try:
            worker.execute(
                "select public.finish_solve(%s,%s,%s,%s,null)",
                (org, incident, job, first["lease_token"]),
            )
        except psycopg.Error as exc:
            assert exc.diag.message_primary == "lease_expired"
        else:
            raise AssertionError("old lease published")
        run, result = admin.execute(
            "select id,result from public.solve_runs where job_id=%s", (job,)
        ).fetchone()
        policy = result["alternatives"][0]["policy_hash"]
        approve = {"run": str(run), "policy": policy, "expected": 1}
        admin.execute("update public.stock_lots set physical_ml=1 where id=%s", (lot,))
        assert (
            rpc("approve_policy", approve | {"request": str(uuid4())}).json()["message"]
            == "insufficient_stock"
        )
        assert (
            admin.execute(
                "select count(*) from public.assignments where incident_id=%s",
                (incident,),
            ).fetchone()[0]
            == 0
        )
        admin.execute(
            "update public.stock_lots set physical_ml=100 where id=%s", (lot,)
        )
        with ThreadPoolExecutor(2) as pool:
            requests = [approve | {"request": str(uuid4())} for _ in range(2)]
            results = list(pool.map(lambda p: rpc("approve_policy", p), requests))
        winner = next(i for i, r in enumerate(results) if r.is_success)
        receipt = success(results[winner])
        assert results[1 - winner].json()["message"] == "stale_revision"
        assert success(rpc("approve_policy", requests[winner])) == receipt
        assert len(receipt["assignments"]) == 2
        assignments = receipt["assignments"]
        conditional = admin.execute(
            "select id from public.assignments where incident_id=%s and resource_id=%s",
            (
                incident,
                resources[
                    dict(result["alternatives"][0]["branches"])["east"][0]["crew"]
                ],
            ),
        ).fetchone()[0]

        def transition(state, rev):
            return {
                "assignment": str(conditional),
                "expected": rev,
                "target": state,
                "note": "verified field report",
                "consumed_ml": 0,
                "request": str(uuid4()),
            }

        success(rpc("update_assignment", transition("acknowledged", 1)))
        assert (
            rpc("update_assignment", transition("underway", 2)).json()["message"]
            == "observation_required"
        )
        success(
            rpc(
                "record_observation",
                {
                    "run": str(run),
                    "policy": policy,
                    "outcome": "east",
                    "note": "Field observer confirmed east crossing",
                    "request": str(uuid4()),
                },
            )
        )
        for identifier in assignments:
            reserved = admin.execute(
                "select reserved_ml from public.stock_reservations where assignment_id=%s",
                (identifier,),
            ).fetchone()
            for revision, state in enumerate(
                ["acknowledged", "underway", "completed"], 1
            ):
                if identifier == str(conditional) and revision == 1:
                    continue
                body = {
                    "assignment": identifier,
                    "expected": revision,
                    "target": state,
                    "note": "exercise outcome",
                    "consumed_ml": (reserved[0] if reserved else 0)
                    if state == "completed"
                    else 0,
                    "request": str(uuid4()),
                }
                receipt = success(rpc("update_assignment", body))
                assert success(rpc("update_assignment", body)) == receipt
        assert (
            admin.execute(
                "select physical_ml from public.stock_lots where id=%s", (lot,)
            ).fetchone()[0]
            == 40
        )
        assert (
            admin.execute(
                "select count(*) from public.resource_reservations where incident_id=%s and active",
                (incident,),
            ).fetchone()[0]
            == 0
        )
        print(
            "Verified lease takeover, stale publisher rejection, atomic rollback, racing approvals, crew/stock reservations, acknowledgments and idempotent consumption."
        )
finally:
    with psycopg.connect(cfg["DB_URL"], autocommit=True) as admin:
        admin.execute(sql.SQL("drop role {}").format(sql.Identifier(role)))
