"""Offline staging configuration and artifact checks. Print names and status only."""

import argparse
import os
import re
import ssl
import subprocess
from pathlib import Path
from uuid import UUID

from psycopg import Error as DatabaseError
from psycopg.conninfo import conninfo_to_dict

ROOT = Path(__file__).resolve().parents[2]
REQUIRED = (
    "SETU_WEB_HOST",
    "SETU_PROJECT_REF",
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "SETU_WORKER_IMAGE",
    "SETU_WORKER_DIGEST",
    "SETU_WORKER_DSN",
    "SETU_DB_CA_FILE",
    "SETU_EXERCISE_ORG",
)
ACCOUNTS = (
    "SETU_EXERCISE_EMAIL",
    "SETU_EXERCISE_PASSWORD",
    "SETU_FIELD_EMAIL",
    "SETU_FIELD_PASSWORD",
)
HOST = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}")


def endpoint(d, ref, role, pool_host):
    if d.get("port", "5432") != "5432" or d.get("hostaddr") or d.get("service"):
        return False
    if pool_host:
        return (
            bool(
                re.fullmatch(r"aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com", pool_host)
            )
            and d.get("host") == pool_host
            and d.get("user") == f"{role}.{ref}"
        )
    return d.get("host") == f"db.{ref}.supabase.co" and d.get("user") == role


def check(env, artifacts=False, dist=ROOT / "dist", phase="runtime"):
    errors = {key: "missing" for key in REQUIRED if not env.get(key)}

    def require(key, condition):
        if not condition:
            errors.setdefault(key, "invalid")

    ref = env.get("SETU_PROJECT_REF", "")
    require("SETU_PROJECT_REF", re.fullmatch("[a-z0-9]{20}", ref))
    require("SETU_WEB_HOST", HOST.fullmatch(env.get("SETU_WEB_HOST", "")))
    require(
        "VITE_SUPABASE_URL",
        env.get("VITE_SUPABASE_URL") == f"https://{ref}.supabase.co",
    )
    require(
        "VITE_SUPABASE_PUBLISHABLE_KEY",
        re.fullmatch(
            r"sb_publishable_[A-Za-z0-9_-]{10,}",
            env.get("VITE_SUPABASE_PUBLISHABLE_KEY", ""),
        ),
    )
    require(
        "SETU_WORKER_DIGEST",
        re.fullmatch(r"sha256:[a-f0-9]{64}", env.get("SETU_WORKER_DIGEST", "")),
    )
    require(
        "SETU_WORKER_IMAGE",
        re.fullmatch(
            r"setu-worker:stage-[a-f0-9]{7,40}", env.get("SETU_WORKER_IMAGE", "")
        ),
    )
    try:
        UUID(env.get("SETU_EXERCISE_ORG", ""))
    except ValueError:
        require("SETU_EXERCISE_ORG", False)
    planner_key = "VITE_DEMO_PLANNER_URL"
    if planner_key in env:
        require(
            planner_key, env[planner_key] == "https://setu-demo-planner.onrender.com"
        )
    if phase == "verification":
        common = {
            "SETU_WEB_HOST",
            "SETU_PROJECT_REF",
            "SETU_EXERCISE_ORG",
            "VITE_SUPABASE_URL",
            "VITE_SUPABASE_PUBLISHABLE_KEY",
        }
        common.add(planner_key)
        errors = {key: status for key, status in errors.items() if key in common}
        errors.update({key: "missing" for key in ACCOUNTS if not env.get(key)})
        for k in ("SETU_EXERCISE_EMAIL", "SETU_FIELD_EMAIL"):
            require(k, re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", env.get(k, "")))
        require(
            "SETU_FIELD_EMAIL",
            env.get("SETU_FIELD_EMAIL", "").lower()
            != env.get("SETU_EXERCISE_EMAIL", "").lower(),
        )
        return errors
    if phase == "provision":
        errors = {
            key: status
            for key, status in errors.items()
            if key in ("SETU_PROJECT_REF", "SETU_EXERCISE_ORG")
        }
        for key in (
            "SETU_COMMANDER_ID",
            "SETU_FIELD_ID",
            "SETU_ADMIN_DSN",
            *(
                ("SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD")
                if not env.get("SETU_POOLER_HOST")
                else ()
            ),
        ):
            if not env.get(key):
                errors[key] = "missing"
        for key in ("SETU_COMMANDER_ID", "SETU_FIELD_ID"):
            try:
                UUID(env.get(key, ""))
            except ValueError:
                require(key, False)
        require(
            "SETU_FIELD_ID", env.get("SETU_COMMANDER_ID") != env.get("SETU_FIELD_ID")
        )
        try:
            admin = conninfo_to_dict(env.get("SETU_ADMIN_DSN", ""))
            require(
                "SETU_ADMIN_DSN",
                endpoint(admin, ref, "postgres", env.get("SETU_POOLER_HOST"))
                and admin.get("dbname") == "postgres"
                and bool(admin.get("sslrootcert"))
                and admin.get("sslmode") == "verify-full"
                and not admin.get("hostaddr")
                and not admin.get("service"),
            )
        except DatabaseError:
            require("SETU_ADMIN_DSN", False)
        return errors
    for k, role in (
        ("SETU_WORKER_DSN", "setu_stage_solver"),
        ("SETU_INGEST_DSN", "setu_stage_ingestor"),
    ):
        if k == "SETU_INGEST_DSN" and not (env.get(k) or env.get("SETU_FEEDS")):
            continue
        try:
            d = conninfo_to_dict(env.get(k, ""))
            require(
                k,
                endpoint(d, ref, role, env.get("SETU_POOLER_HOST"))
                and d.get("dbname") == "postgres"
                and bool(d.get("password"))
                and d.get("sslmode") == "verify-full"
                and d.get("sslrootcert")
                == (
                    "/etc/secrets/db-ca.pem"
                    if phase == "render-worker"
                    else "/run/setu/ca.crt"
                )
                and not d.get("hostaddr")
                and not d.get("service"),
            )
        except (DatabaseError, ValueError):
            require(k, False)
    if env.get("SETU_FEEDS") or env.get("SETU_INGEST_DSN"):
        try:
            from pydantic import TypeAdapter
            from setu.ingestion.scheduled import Feed

            feeds = TypeAdapter(list[Feed]).validate_json(env.get("SETU_FEEDS", ""))
            require(
                "SETU_FEEDS",
                bool(feeds)
                and all(
                    str(f.org) == env.get("SETU_EXERCISE_ORG")
                    and (f.provider != "nwps" or f.station)
                    for f in feeds
                ),
            )
        except (ValueError, TypeError):
            require("SETU_FEEDS", False)
    for k in env:
        if k.startswith("VITE_") and k not in (
            planner_key,
            "VITE_SUPABASE_URL",
            "VITE_SUPABASE_PUBLISHABLE_KEY",
        ):
            errors[k] = "unexpected browser variable"
    ca = env.get("SETU_DB_CA_FILE", "")
    require(
        "SETU_DB_CA_FILE", bool(ca) and Path(ca).is_absolute() and Path(ca).is_file()
    )
    if ca and "SETU_DB_CA_FILE" not in errors:
        try:
            ssl.create_default_context(cafile=ca)
        except (ssl.SSLError, OSError):
            require("SETU_DB_CA_FILE", False)
    if phase == "render-worker":
        require("SETU_POOLER_HOST", bool(env.get("SETU_POOLER_HOST")))
        return {
            k: v
            for k, v in errors.items()
            if k
            in (
                "SETU_PROJECT_REF",
                "SETU_POOLER_HOST",
                "SETU_WORKER_DSN",
                "SETU_FEEDS",
                "SETU_INGEST_DSN",
                "SETU_DB_CA_FILE",
                "SETU_EXERCISE_ORG",
            )
            or k.startswith("VITE_")
            and v == "unexpected browser variable"
        }
    if artifacts:
        try:
            digest = subprocess.check_output(
                [
                    "docker",
                    "image",
                    "inspect",
                    "--platform",
                    "linux/amd64",
                    "--format",
                    "{{.Id}}",
                    env.get("SETU_WORKER_IMAGE", ""),
                ],
                stderr=subprocess.DEVNULL,
                text=True,
            ).strip()
            require("worker artifact", digest == env.get("SETU_WORKER_DIGEST"))
        except (OSError, subprocess.SubprocessError):
            require("worker artifact", False)
        require(
            "web artifact", all((dist / f).is_file() for f in ("index.html", "sw.js"))
        )
        js = b"".join(p.read_bytes() for p in (dist / "assets").glob("*.js"))
        web_keys = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"]
        if planner_key in env:
            web_keys.append(planner_key)
        for key in web_keys:
            require(
                "web build environment", bool(env.get(key)) and env[key].encode() in js
            )
        for key in (
            "SUPABASE_SERVICE_ROLE_KEY",
            "SUPABASE_ACCESS_TOKEN",
            "SETU_WORKER_DSN",
            "SETU_INGEST_DSN",
            "SETU_ADMIN_DSN",
            "SETU_EXERCISE_PASSWORD",
            "SETU_FIELD_PASSWORD",
        ):
            if env.get(key) and env[key].encode() in js:
                errors["web artifact"] = "server credential detected"
            if key.endswith("_DSN") and env.get(key):
                try:
                    password = conninfo_to_dict(env[key]).get("password")
                    if password and password.encode() in js:
                        errors["web artifact"] = "server credential detected"
                except DatabaseError:
                    require(key, False)
    return errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--artifacts", action="store_true")
    parser.add_argument(
        "--phase",
        choices=("runtime", "provision", "verification", "render-worker"),
        default="runtime",
    )
    args = parser.parse_args()
    if args.artifacts and args.phase != "runtime":
        parser.error("--artifacts applies to runtime")
    problems = check(os.environ, args.artifacts, phase=args.phase)
    for name, status in sorted(problems.items()):
        print(f"{name}: {status}")
    if not problems:
        print(
            "Local configuration checks passed. Remote identity, permissions and connectivity require an authorized smoke test."
        )
    raise SystemExit(bool(problems))
