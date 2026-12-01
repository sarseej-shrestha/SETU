"""Exercise historical policy metadata and live scope against an isolated SQL transaction."""

import json
import os
import subprocess
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

cfg = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert cfg["API_URL"] == "http://127.0.0.1:54321"
with psycopg.connect(cfg["DB_URL"]) as db:
    with db.transaction(force_rollback=True):
        org, incident, user = uuid4(), uuid4(), uuid4()
        db.execute("insert into auth.users(id) values(%s)", (user,))
        db.execute(
            "insert into public.organizations values(%s,'Objective qualification')",
            (org,),
        )
        db.execute(
            "insert into public.memberships values(%s,%s,'coordinator')", (org, user)
        )
        db.execute(
            "insert into public.incidents(organization_id,id,title,timezone,mode) values(%s,%s,'Objective scope','UTC','live')",
            (org, incident),
        )
        db.execute(
            "insert into public.incident_revisions values(%s,%s,1,now(),'created')",
            (org, incident),
        )
        snap = {
            "engine_revision": "archived",
            "planner": {"horizon_s": 600, "crews": [{"id": "a"}]},
        }
        db.execute(
            "insert into public.planning_inputs values(%s,%s,1,%s)",
            (org, incident, Jsonb(snap)),
        )
        db.execute("select set_config('request.jwt.claim.sub',%s,true)", (str(user),))
        for objective, error in [
            ("water.leximax.v2", "exercise_only"),
            ("unknown", "unsupported_objective"),
        ]:
            try:
                with db.transaction():
                    db.execute("set local role authenticated")
                    db.execute(
                        "select public.compare_objective(%s,%s,1,%s,9000,300,array['a'],%s)",
                        (org, incident, uuid4(), objective),
                    )
            except psycopg.Error as exc:
                assert exc.diag.message_primary == error
            else:
                raise AssertionError("unexpected live selection")
        # Historical fixture: immutable run with an old-format snapshot and policy.
        db.execute(
            "update public.incidents set mode='exercise' where organization_id=%s and id=%s",
            (org, incident),
        )
        job = db.execute(
            "insert into public.solve_jobs(organization_id,incident_id,input_revision,snapshot,correlation_id,status) values(%s,%s,1,%s,%s,'complete') returning id",
            (org, incident, Jsonb(snap), uuid4()),
        ).fetchone()[0]
        try:
            with db.transaction():
                db.execute(
                    "insert into public.solve_runs(organization_id,incident_id,job_id,snapshot,input_hash,result) select organization_id,incident_id,id,snapshot,'mismatched','{}' from public.solve_jobs where id=%s",
                    (job,),
                )
        except psycopg.Error as exc:
            assert exc.diag.message_primary == "invalid_result_binding"
        else:
            raise AssertionError("published an unbound result")
        lot = uuid4()
        db.execute(
            "insert into public.stock_lots values(%s,%s,%s,100)", (org, incident, lot)
        )
        legacy = dict(
            snap,
            planner={"crews": []},
            resource_bindings={},
            lot_id=str(lot),
            planning_clock="2026-01-01T00:00:00Z",
            valid_until="2099-01-01T00:00:00Z",
        )
        result = {
            "status": "complete_within_declared_space",
            "alternatives": [
                {
                    "policy_hash": "legacy-policy",
                    "initial": [],
                    "branches": [["unconditional", []]],
                }
            ],
        }
        run = db.execute(
            "insert into public.solve_runs(organization_id,incident_id,job_id,snapshot,input_hash,result) values(%s,%s,%s,%s,'archived-hash',%s) returning id",
            (org, incident, job, Jsonb(legacy), Jsonb(result)),
        ).fetchone()[0]
        db.execute("set local role authenticated")
        receipt = db.execute(
            "select public.approve_policy(%s,%s,%s,'legacy-policy',1,%s)",
            (org, incident, run, uuid4()),
        ).fetchone()[0]
        d = receipt["decision"]
        assert (
            d["objective_version"],
            d["input_revision"],
            d["engine_revision"],
            d["input_hash"],
        ) == ("water.v1", 1, "archived", "archived-hash")
        doc = db.execute(
            "select public.get_handover(%s,%s,%s)", (org, incident, receipt["revision"])
        ).fetchone()[0]
        assert doc["decision"] == d
print("Live objective gate and legacy v1 approval, provenance and handover passed.")
