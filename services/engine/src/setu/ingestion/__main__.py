import argparse
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

import httpx
import psycopg

from .feeds import Collector

p = argparse.ArgumentParser()
p.add_argument("org", type=UUID)
sub = p.add_subparsers(dest="source", required=True)
g = sub.add_parser("gdacs")
g.add_argument("start")
g.add_argument("end")
g.add_argument("--mode", choices=["historical", "live"], required=True)
sub.add_parser("gdacs-live")
n = sub.add_parser("nwps")
n.add_argument("station")
replay = sub.add_parser("nwps-replay")
replay.add_argument(
    "package", type=Path, help="Robert package containing gauge.json and nwps-replay/"
)
args = p.parse_args()
with (
    psycopg.connect(os.environ["SETU_INGEST_DSN"], autocommit=True) as db,
    httpx.Client(timeout=15, follow_redirects=True) as client,
):
    c = Collector(db, client, args.org)
    if args.source == "gdacs":
        name = "GDACS/" + args.mode
        c.collect(name, lambda: c.gdacs(name, args.start, args.end, args.mode))
    elif args.source == "gdacs-live":
        name = "GDACS/discovery"
        last = db.execute(
            "select last_success from public.source_health where organization_id=%s and feed=%s",
            (args.org, name),
        ).fetchone()
        today = datetime.now(UTC).date()
        since = (
            last[0].astimezone(UTC).date() if last and last[0] else today
        ) - timedelta(days=2)
        c.collect(
            name, lambda: c.gdacs(name, since.isoformat(), today.isoformat(), "live")
        )
    elif args.source == "nwps-replay":
        record = json.loads((args.package / "gauge.json").read_text())
        station = record["key"].split("/")[0]
        name = "NWPS/replay/" + station
        hashes = {
            "station": record["revision"].split("/")[1],
            "stageflow": record["raw_sha256"],
        }
        c.collect(
            name, lambda: c.nwps(name, station, (args.package / "nwps-replay", hashes))
        )
    else:
        name = "NWPS/" + args.station.upper()
        c.collect(name, lambda: c.nwps(name, args.station.upper()))
