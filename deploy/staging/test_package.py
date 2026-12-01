"""Offline checks of Compose, the actual web bundle, AMD64 image and secret-safe preflight."""

import os
import subprocess
import tempfile
from pathlib import Path
from uuid import uuid4

import certifi
import httpx
from preflight import ROOT, check

STAGING = Path(__file__).resolve().parent
CADDY = "caddy:2-alpine@sha256:fc9cbc100585871d18d4e451cca7021785c90a7006087427ae5ceb3e4efe6424"
worker = os.environ["SETU_TEST_WORKER_IMAGE"]
digest = subprocess.check_output(
    [
        "docker",
        "image",
        "inspect",
        "--platform",
        "linux/amd64",
        "--format",
        "{{.Id}}",
        worker,
    ],
    text=True,
).strip()
ref = "a" * 20
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    ca = path / "ca.pem"
    ca.write_bytes(Path(certifi.where()).read_bytes())
    env = {
        "SETU_WORKER_IMAGE": worker,
        "SETU_WORKER_DIGEST": digest,
        "SETU_PROJECT_REF": ref,
        "SETU_WEB_HOST": "staging.example.test",
        "SETU_EXERCISE_ORG": str(uuid4()),
        "SETU_DB_CA_FILE": str(ca),
        "VITE_SUPABASE_URL": f"https://{ref}.supabase.co",
        "VITE_SUPABASE_PUBLISHABLE_KEY": "sb_publishable_testfixture123",
        "SETU_EXERCISE_EMAIL": "coordinator@example.test",
        "SETU_EXERCISE_PASSWORD": "private-commander-test-only",
        "SETU_FIELD_EMAIL": "field@example.test",
        "SETU_FIELD_PASSWORD": "private-field-test-only",
        "SETU_WORKER_DSN": f"postgresql://setu_stage_solver:private-test-only@db.{ref}.supabase.co/postgres?sslmode=verify-full&sslrootcert=/run/setu/ca.crt",
    }
    assert check(env) == {}
    assert check(env, phase="verification") == {}
    assert "SETU_ADMIN_DSN" in check(env, phase="provision")
    assert "SETU_FIELD_EMAIL" in check(
        env | {"SETU_FIELD_EMAIL": env["SETU_EXERCISE_EMAIL"]}, phase="verification"
    )
    invalid = env | {
        "SETU_WORKER_DSN": "private-broken-dsn",
        "SETU_FIELD_EMAIL": env["SETU_EXERCISE_EMAIL"],
    }
    rejected = subprocess.run(
        ["services/engine/.venv/bin/python", str(STAGING / "preflight.py")],
        env=os.environ | invalid,
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert rejected.returncode == 1 and "SETU_WORKER_DSN: invalid" in rejected.stdout
    assert "private-" not in rejected.stdout + rejected.stderr
    assert "VITE_SUPABASE_URL" in check({}) and "SETU_FEEDS" in check(
        env | {"SETU_FEEDS": "wrong"}
    )
    subprocess.run(
        ["docker", "compose", "-f", str(STAGING / "compose.yaml"), "config", "--quiet"],
        env=os.environ | env,
        check=True,
    )
    out = path / "dist"
    subprocess.run(
        ["node_modules/.bin/vite", "build", "--outDir", str(out)],
        cwd=ROOT,
        env=os.environ | {k: v for k, v in env.items() if k.startswith("VITE_")},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        check=True,
    )
    assert not check(env, True, out)
    (out / "assets" / "leak.js").write_text(env["SETU_FIELD_PASSWORD"])
    assert "web artifact" in check(env, True, out)
    (out / "assets" / "leak.js").unlink()
    container = subprocess.check_output(
        [
            "docker",
            "run",
            "-d",
            "--platform",
            "linux/amd64",
            "-p",
            "127.0.0.1::8080",
            "-e",
            "SETU_WEB_HOST=:8080",
            "-v",
            str(STAGING / "Caddyfile") + ":/etc/caddy/Caddyfile:ro",
            "-v",
            str(out) + ":/srv/web:ro",
            CADDY,
        ],
        text=True,
    ).strip()
    try:
        port = subprocess.check_output(
            ["docker", "port", container, "8080/tcp"], text=True
        ).strip()
        import time

        for attempt in range(40):
            try:
                r = httpx.get("http://" + port + "/operations")
                r.raise_for_status()
                break
            except httpx.HTTPError:
                time.sleep(0.25)
        else:
            raise RuntimeError("staging web origin failed")
        assert (
            r.content == (out / "index.html").read_bytes()
            and r.headers["cache-control"] == "no-cache"
        )
        r = httpx.get("http://" + port + "/sw.js")
        assert (
            r.content == (out / "sw.js").read_bytes()
            and r.headers["cache-control"] == "no-cache"
        )
        asset = next((out / "assets").glob("*.js"))
        r = httpx.get("http://" + port + "/assets/" + asset.name)
        assert (
            r.content == asset.read_bytes()
            and "immutable" in r.headers["cache-control"]
        )
    finally:
        subprocess.run(
            ["docker", "rm", "-f", container], check=True, stdout=subprocess.DEVNULL
        )
print(
    "Staging preflight, redaction, actual bundle settings, AMD64 runtime identity, Compose and Caddy local routing passed."
)
