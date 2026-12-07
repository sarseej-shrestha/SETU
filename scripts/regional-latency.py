"""Measure a running, explicitly selected exercise deployment using coordinator access."""

import argparse
import concurrent.futures
import csv
import json
import math
import os
import time
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import httpx

ROOT = Path(__file__).resolve().parents[1]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--environment", choices=("local", "hosted"), required=True)
    p.add_argument("--requests", type=int, default=50)
    p.add_argument("--concurrency", type=int, default=2)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument(
        "--on-demand",
        action="store_true",
        help="Use the dedicated public Robert exercise planner",
    )
    a = p.parse_args()
    if not 1 <= a.concurrency <= 4 or not 1 <= a.requests <= 100:
        p.error("Use 1–100 requests and 1–4 concurrent requests")
    url = os.environ["SETU_EXERCISE_URL"]
    host = urlsplit(url)
    if a.environment == "hosted" and (
        host.scheme != "https" or host.hostname != os.environ["SETU_AUTHORIZED_HOST"]
    ):
        raise ValueError("Expected explicitly selected HTTPS host")
    if a.environment == "local" and host.hostname != "127.0.0.1":
        raise ValueError("Expected local exercise stack")
    org = str(UUID(os.environ["SETU_EXERCISE_ORG"]))
    if a.on_demand and (
        a.environment != "hosted"
        or url != "https://tfxfcbsjbthsianwbqny.supabase.co"
        or org != "d0779e1c-12bf-506d-8ab1-32235fc9c74c"
    ):
        p.error("Select the dedicated hosted demonstration tenant")
    settings = {}
    with (ROOT / "regions/robert-v1/setup.csv").open() as f:
        for entry in csv.DictReader(f):
            key = entry.pop("input")
            settings[key] = entry
    headers = {"apikey": os.environ["SETU_EXERCISE_PUBLIC_KEY"]}
    with httpx.Client(base_url=url, headers=headers, timeout=15) as http:
        login = http.post(
            "/auth/v1/token?grant_type=password",
            json={
                "email": os.environ["SETU_EXERCISE_EMAIL"],
                "password": os.environ["SETU_EXERCISE_PASSWORD"],
            },
        )
        login.raise_for_status()
        http.headers["Authorization"] = "Bearer " + login.json()["access_token"]

        def rpc(name, body):
            r = http.post("/rest/v1/rpc/" + name, json=body)
            r.raise_for_status()
            return r.json()

        def trial(i):
            prepared_at = time.perf_counter()
            incident = rpc(
                "reset_robert_exercise",
                {
                    "org": org,
                    "request": str(uuid4()),
                    "variant": "A" if i % 2 == 0 else "B",
                    "settings": settings,
                },
            )
            requested = time.perf_counter()
            job = rpc(
                "compare_policies",
                {
                    "org": org,
                    "incident": incident["id"],
                    "expected": incident["revision"],
                    "request": str(uuid4()),
                    "coverage_bp": 10000,
                    "deadline": 300,
                    "crew_ids": ["a", "b"],
                },
            )["job_id"]
            if a.on_demand:
                ticket = rpc(
                    "issue_demo_wake",
                    {"org": org, "incident": incident["id"], "job": job},
                )
                # The worker receives only a one-time ticket. The Supabase session stays on its origin.
                response = httpx.post(
                    "https://setu-demo-planner.onrender.com/solve",
                    content=ticket,
                    headers={
                        "Origin": "https://setu-development.onrender.com",
                        "Content-Type": "text/plain",
                    },
                    timeout=120,
                )
                response.raise_for_status()
                if response.json().get("status") != "ranked":
                    raise RuntimeError("Hosted planner did not publish this request")
            while time.perf_counter() - requested < (130 if a.on_demand else 65):
                r = http.get(
                    "/rest/v1/solve_runs",
                    params={
                        "select": "result",
                        "organization_id": "eq." + org,
                        "job_id": "eq." + job,
                    },
                )
                r.raise_for_status()
                if r.json():
                    finished = time.perf_counter()
                    result = r.json()[0]["result"]
                    if (
                        not result["alternatives"]
                        or len(result["exercise_comparison"]["variations"]) != 8
                    ):
                        raise RuntimeError("Incomplete regional result")
                    attribution = {}
                    if a.on_demand:
                        receipt = http.get(
                            "/rest/v1/solve_jobs",
                            params={
                                "id": "eq." + job,
                                "organization_id": "eq." + org,
                                "select": "due_at,lease_expires,lease_owner,attempts,status",
                            },
                        )
                        receipt.raise_for_status()
                        [row] = receipt.json()
                        if (row["lease_owner"], row["attempts"], row["status"]) != (
                            "setu_demo_host_solver",
                            1,
                            "complete",
                        ):
                            raise RuntimeError("Unexpected worker, retry or status")
                        # Both timestamps use the database clock; this is the initial 30 s lease.
                        claimed = datetime.fromisoformat(
                            row["lease_expires"]
                        ) - timedelta(seconds=30)
                        attribution = {
                            "queue_s": (
                                claimed - datetime.fromisoformat(row["due_at"])
                            ).total_seconds(),
                            "job": job,
                        }
                    return {
                        **attribution,
                        "trial": i,
                        "request_to_ranked_s": finished - requested,
                        "reset_to_ranked_s": finished - prepared_at,
                        "status": result["status"],
                        "policies": result["evaluated"],
                    }
                time.sleep(0.05)
            raise RuntimeError("Timed out waiting for exercise worker")

        with concurrent.futures.ThreadPoolExecutor(max_workers=a.concurrency) as pool:
            rows = list(pool.map(trial, range(a.requests)))
    report = {
        "environment": a.environment,
        "requests": a.requests,
        "concurrency": a.concurrency,
        "road_nodes": 13,
        "directed_edges": 20,
        "candidate_routes": 2,
        "scope": "One reusable worker deployment, preexisting database and warm caches. Includes network and 50ms read polling. Creates a fresh exercise incident per request.",
        "rows": rows,
    }
    for field in ("request_to_ranked_s", "reset_to_ranked_s"):
        report["p95_" + field] = sorted(r[field] for r in rows)[
            math.ceil(0.95 * len(rows)) - 1
        ]
    if a.on_demand:
        report["scope"] = (
            "Warm Render Free Python web service in Virginia, hosted Supabase, two crews per exercise. Request through first persisted ranked result, including ticket exchange and HTTPS. Hardware model undisclosed. No Mac worker."
        )
        report["percentile"] = "nearest rank"
        report["p95_queue_s"] = sorted(row["queue_s"] for row in rows)[
            math.ceil(0.95 * len(rows)) - 1
        ]
    a.output.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
