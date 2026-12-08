"""Process one authenticated exercise ticket per HTTP request. No idle polling."""

import json
import os
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, HTTPServer
from uuid import UUID

import psycopg
from psycopg.types.json import Jsonb
from setu.worker.decision import solve_snapshot
from setu.worker.revision import engine_revision


def execute(ticket):
    with psycopg.connect(
        os.environ["SETU_WORKER_DSN"], autocommit=True, connect_timeout=8
    ) as db:
        job = db.execute("select public.claim_demo_wake(%s)", (ticket,)).fetchone()[0]
        if job is None:
            return "check_job"
        result = None
        snap = job["snapshot"]
        if (
            snap["engine_revision"] == engine_revision()
            and snap["data_mode"] == "exercise"
        ):
            result = Jsonb(solve_snapshot(snap, job["input_hash"]))
        run = db.execute(
            "select public.finish_solve(%s,%s,%s,%s,%s)",
            (
                job["organization_id"],
                job["incident_id"],
                job["id"],
                job["lease_token"],
                result,
            ),
        ).fetchone()[0]
        return "ranked" if run else "check_job"


class WakeBudget:
    """Bound database attempts on the single synchronous demonstration instance."""

    def __init__(self, limit=120):
        self.limit = limit
        self.attempts = deque()

    def allow(self, now):
        while self.attempts and self.attempts[0] <= now - 60:
            self.attempts.popleft()
        if len(self.attempts) >= self.limit:
            return False
        self.attempts.append(now)
        return True


class Handler(BaseHTTPRequestHandler):
    timeout = 8
    budget = WakeBudget()

    def log_request(self, code="-", size="-"):
        # Never log raw request targets or one-use tickets.
        self.log_message("request status=%s", code)

    def reply(self, code, status):
        body = json.dumps({"status": status}).encode()
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", os.environ["SETU_WEB_ORIGIN"])
        if code == 429:
            self.send_header("Retry-After", "60")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(200, "listening") if self.path == "/health" else self.reply(
            404, "unknown"
        )

    def do_POST(self):
        if (
            self.path != "/solve"
            or self.headers.get("Origin") != os.environ["SETU_WEB_ORIGIN"]
        ):
            return self.reply(403, "unavailable")
        try:
            if int(self.headers.get("Content-Length", "0")) != 36:
                return self.reply(400, "invalid_request")
            self.connection.settimeout(8)
            ticket = UUID(self.rfile.read(36).decode("ascii"))
        except (ValueError, OSError):
            return self.reply(400, "invalid_request")
        try:
            if not self.budget.allow(time.monotonic()):
                return self.reply(429, "request_limit")
            status = execute(ticket)
        except psycopg.Error as exc:
            if exc.diag.message_primary == "invalid_ticket":
                return self.reply(403, "invalid_ticket")
            return self.reply(503, "retry")
        except (ValueError, KeyError, TypeError):
            return self.reply(503, "check_job")
        self.reply(200, status)


if __name__ == "__main__":
    HTTPServer(
        ("0.0.0.0", int(os.environ.get("PORT", "10000"))), Handler
    ).serve_forever()
