import argparse
import json
import os
import re
from uuid import UUID

import httpx
import psycopg

from setu.ingestion.feeds import Collector, fingerprint
from .flood import bounded_asset, summarize

parser = argparse.ArgumentParser()
parser.add_argument("scene")
parser.add_argument("bounds", nargs=4, type=float)
parser.add_argument("--publish-org", type=UUID)
args = parser.parse_args()
if not re.fullmatch(r"[A-Za-z0-9_]+", args.scene):
    parser.error("invalid scene ID")
url = "https://stac.eodc.eu/api/v1/collections/GFM/items/" + args.scene
with httpx.Client(timeout=30) as http:

    def load(url):
        return bounded_asset(http, url)

    if args.publish_org:
        with psycopg.connect(os.environ["SETU_INGEST_DSN"], autocommit=True) as db:
            c = Collector(db, http, args.publish_org)

            def publish():
                item, digest = c.fetch(url)

                def save_asset(href):
                    data = load(href)
                    db.execute(
                        "insert into public.source_payloads(organization_id,hash,body) values(%s,%s,%s) on conflict do nothing",
                        (args.publish_org, fingerprint(data), data),
                    )
                    return data

                detail = summarize(item, args.bounds, save_asset)
                detail["title"] = "Flood exposure review · " + args.scene
                revision = fingerprint(json.dumps(detail, sort_keys=True).encode())
                c.item("GFM", args.scene, revision, "historical", digest, detail)
                print(json.dumps(detail))

            c.collect("GFM", publish)
    else:
        response = http.get(url)
        response.raise_for_status()
        print(json.dumps(summarize(response.json(), args.bounds, load), indent=2))
