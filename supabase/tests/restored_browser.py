"""Run production browser checks using fresh local gateway, Auth and REST containers
connected exclusively to the database created by restore_drill.py.
"""

import argparse
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

import httpx
from psycopg.conninfo import make_conninfo

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument(
    "--report", type=Path, default=root / "evaluation/evidence/local-restore.json"
)
parser.add_argument("--expired-session", action="store_true")
parser.add_argument(
    "--stack", type=Path, help="Isolated Supabase CLI project directory"
)
args = parser.parse_args()
report = json.loads(args.report.read_text())
name = report["isolated_database"]
project = report["project"] if args.stack else "setu-december"
if args.stack and not re.fullmatch(r"setu-quality-[a-z0-9]+", project):
    raise ValueError("expected dedicated recovery project")
if not re.fullmatch(r"setu_restore_[a-f0-9]{32}", name):
    raise ValueError("expected a drill database")
config = json.loads(
    subprocess.check_output(
        [
            os.environ.get("SUPABASE_CLI", "supabase"),
            "status",
            *(["--workdir", str(args.stack)] if args.stack else []),
            "-o",
            "json",
        ],
        stderr=subprocess.DEVNULL,
    )
)
if config["API_URL"] != (
    "http://127.0.0.1:56321" if args.stack else "http://127.0.0.1:54321"
):
    raise ValueError("local Supabase required")
names = {
    kind: "setu_test_" + kind + "_" + uuid4().hex for kind in ("auth", "rest", "kong")
}
created = []
network = "supabase_network_" + project


def docker(*args, **kwargs):
    return subprocess.check_output(["docker", *args], **kwargs)


with tempfile.TemporaryDirectory() as tmp:
    try:
        for kind in ("auth", "rest", "kong"):
            src = "supabase_" + kind + "_" + project
            meta = json.loads(docker("inspect", src))[0]
            env = dict(p.split("=", 1) for p in meta["Config"]["Env"])
            if kind in ("auth", "rest"):
                key = "GOTRUE_DB_DATABASE_URL" if kind == "auth" else "PGRST_DB_URI"
                u = urlsplit(env[key])
                assert u.path == "/postgres"
                env[key] = urlunsplit(u._replace(path="/" + name))
                if kind == "auth" and args.expired_session:
                    env["GOTRUE_JWT_EXP"] = "6"
                options = []
            else:
                gateway = docker("exec", src, "cat", "/home/kong/kong.yml").decode()
                for alias in ("auth", "rest"):
                    gateway = re.sub(
                        r"(?<=://)(?:supabase_"
                        + alias
                        + "_"
                        + re.escape(project)
                        + "|"
                        + alias
                        + r")(?=:)",
                        names[alias],
                        gateway,
                    )
                if "supabase_db_" + project in gateway:
                    raise ValueError("unexpected database upstream")
                gateway = re.sub(
                    r"(?<=://)(?:supabase_(?!test_)[\w-]+|edge-runtime|logflare|pg-meta|realtime-dev|realtime|storage-api|studio)(?=:)",
                    "disabled.invalid",
                    gateway,
                )
                kfile = Path(tmp) / "kong.yml"
                kfile.write_text(gateway)
                env = {
                    k: v for k, v in env.items() if not k.startswith("KONG_SSL_CERT")
                }
                env["KONG_DECLARATIVE_CONFIG"] = "/etc/setu-gateway.yml"
                options = [
                    "-p",
                    "127.0.0.1::8000",
                    "-v",
                    str(kfile) + ":/etc/setu-gateway.yml:ro",
                ]
            flags = [f for key in env for f in ("-e", key)]
            # Pass secrets via environment inheritance and never print container configuration.
            docker(
                "run",
                "-d",
                "--name",
                names[kind],
                "--network",
                network,
                *options,
                *flags,
                meta["Image"],
                env=os.environ | env,
            )
            created.append(names[kind])
        endpoint = (
            "http://" + docker("port", names["kong"], "8000/tcp").decode().strip()
        )
        assert urlsplit(endpoint).hostname == "127.0.0.1"
        for attempt in range(50):
            try:
                if httpx.get(
                    endpoint + "/auth/v1/health",
                    headers={"apikey": config["PUBLISHABLE_KEY"]},
                    timeout=1,
                ).is_success:
                    break
            except httpx.TransportError:
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError("isolated Auth gateway did not become healthy")
        config.update(
            API_URL=endpoint, DB_URL=make_conninfo(config["DB_URL"], dbname=name)
        )
        cfg = Path(tmp) / "local.json"
        cfg.write_text(json.dumps(config))
        cfg.chmod(0o600)
        subprocess.run(
            [
                "node",
                "supabase/tests/expired_session.mjs"
                if args.expired_session
                else "supabase/tests/tenant-workflow.mjs",
            ],
            cwd=root,
            env=os.environ | {"SETU_LOCAL_RESTORE_CONFIG": str(cfg)},
            check=True,
        )
        print("Production browser workflow verified against isolated database", name)
    finally:
        for container in reversed(created):
            docker("rm", "-f", container, stderr=subprocess.DEVNULL)
