import argparse
import os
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
n = sub.add_parser("nwps")
n.add_argument("station")
args = p.parse_args()
with (
    psycopg.connect(os.environ["SETU_INGEST_DSN"], autocommit=True) as db,
    httpx.Client(timeout=15, follow_redirects=True) as client,
):
    c = Collector(db, client, args.org)
    if args.source == "gdacs":
        name = "GDACS/" + args.mode
        c.collect(name, lambda: c.gdacs(name, args.start, args.end, args.mode))
    else:
        name = "NWPS/" + args.station.upper()
        c.collect(name, lambda: c.nwps(name, args.station.upper()))
