"""Persistent lease worker. Each claim commits before computation starts."""

import argparse
import hashlib
import json
import os
import time

import psycopg
from psycopg.types.json import Jsonb
from setu.planner.wire import run


def process(db, engine_revision):
    job = db.execute("select public.claim_solve()").fetchone()[0]
    if job is None:
        return False
    snapshot = job["snapshot"]
    try:
        if snapshot["engine_revision"] != engine_revision:
            raise ValueError("engine revision mismatch")
        result = json.loads(
            json.dumps(run(json.dumps(snapshot["planner"])), default=str)
        )
        for policy in result["alternatives"]:
            content = json.dumps(policy, sort_keys=True, separators=(",", ":")).encode()
            policy["policy_hash"] = hashlib.sha256(content).hexdigest()
    except (KeyError, ValueError, TypeError):
        result = None
    db.execute(
        "select public.finish_solve(%s,%s,%s,%s,%s)",
        (
            job["organization_id"],
            job["incident_id"],
            job["id"],
            job["lease_token"],
            Jsonb(result) if result is not None else None,
        ),
    )
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    from .revision import engine_revision

    if not args.once:
        from setu.ingestion.scheduled import start_configured_feeds

        start_configured_feeds()
    from .health import HEARTBEAT

    revision = engine_revision()
    while True:
        try:
            with psycopg.connect(os.environ["SETU_WORKER_DSN"], autocommit=True) as db:
                while True:
                    try:
                        worked = process(db, revision)
                    except psycopg.Error as exc:
                        if exc.diag.message_primary != "lease_expired":
                            raise
                        worked = True
                    if args.once:
                        return
                    HEARTBEAT.touch()
                    if not worked:
                        time.sleep(1)
        except psycopg.OperationalError:
            if args.once:
                raise
            time.sleep(2)


if __name__ == "__main__":
    main()
