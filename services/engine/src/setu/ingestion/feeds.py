"""Collect official source responses atomically and keep the previous valid revision on failure."""

import gzip
import hashlib
import json
import time
from datetime import date
from urllib.parse import urlencode

import httpx
import psycopg
from psycopg.types.json import Jsonb


def fingerprint(payload):
    return hashlib.sha256(payload).hexdigest()


class Collector:
    def __init__(self, db, client, org):
        self.db = db
        self.http = client
        self.org = org

    def fetch(self, url):
        prior = self.db.execute(
            "select c.etag,c.modified,p.body from public.source_cache c join public.source_payloads p using(organization_id,hash) where c.organization_id=%s and c.url=%s",
            (self.org, url),
        ).fetchone()
        headers = {}
        if prior:
            headers = {
                k: v
                for k, v in zip(("If-None-Match", "If-Modified-Since"), prior[:2])
                if v
            }
        for attempt in range(3):
            try:
                with self.http.stream("GET", url, headers=headers) as response:
                    if response.status_code == 304 and prior:
                        body = bytes(prior[2])
                        return json.loads(body), fingerprint(body)
                    response.raise_for_status()
                    content = bytearray()
                    for part in response.iter_bytes():
                        content.extend(part)
                        if len(content) > 8 * 1024 * 1024:
                            raise ValueError("source payload exceeds 8 MiB")
                    body = bytes(content)
                    etag = response.headers.get("etag")
                    modified = response.headers.get("last-modified")
                break
            except (httpx.TransportError, httpx.HTTPStatusError) as exc:
                if (
                    attempt == 2
                    or isinstance(exc, httpx.HTTPStatusError)
                    and exc.response.status_code not in (429, 500, 502, 503, 504)
                ):
                    raise
                time.sleep(2**attempt)
        parsed = json.loads(body)
        digest = fingerprint(body)
        self.db.execute(
            "insert into public.source_payloads(organization_id,hash,body) values(%s,%s,%s) on conflict do nothing",
            (self.org, digest, body),
        )
        self.db.execute(
            "insert into public.source_cache values(%s,%s,%s,%s,%s) on conflict(organization_id,url) do update set hash=excluded.hash,etag=excluded.etag,modified=excluded.modified",
            (self.org, url, digest, etag, modified),
        )
        return parsed, digest

    def item(self, feed, key, revision, mode, digest, detail):
        self.db.execute(
            "insert into public.source_items(organization_id,feed,item_key,revision,mode,hash,detail) values(%s,%s,%s,%s,%s,%s,%s) on conflict do nothing",
            (self.org, feed, key, revision, mode, digest, Jsonb(detail)),
        )

    def gdacs(self, feed, start, end, mode, page_size=100, max_pages=32):
        if (
            not 1 <= page_size <= 100
            or not 1 <= max_pages <= 32
            or date.fromisoformat(end) < date.fromisoformat(start)
        ):
            raise ValueError("invalid discovery window")
        seen = set()
        for page in range(1, max_pages + 1):
            query = urlencode(
                {
                    "fromdate": start,
                    "todate": end,
                    "pagesize": page_size,
                    "pagenumber": page,
                }
            )
            data, digest = self.fetch(
                "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?" + query
            )
            if data.get("type") != "FeatureCollection" or not isinstance(
                data.get("features"), list
            ):
                raise ValueError("invalid GDACS collection")
            items = data["features"]
            if items and digest in seen:
                raise ValueError("repeated provider page")
            seen.add(digest)
            for item in items:
                props = item["properties"]
                key = f"{props['eventtype']}/{props['eventid']}"
                version = f"{props['episodeid']}/" + fingerprint(
                    json.dumps(item, sort_keys=True, separators=(",", ":")).encode()
                )
                self.item(
                    feed,
                    key,
                    version,
                    mode,
                    digest,
                    {
                        "title": props["name"],
                        "geometry": item["geometry"],
                        "episode": props["episodeid"],
                        "source_modified": props.get("datemodified"),
                        "alert_level": props.get("alertlevel"),
                        "country": props.get("country"),
                        "hazard_type": props.get("eventtype"),
                        "valid_from": props.get("fromdate"),
                        "valid_to": props.get("todate"),
                        "issued_time": None,
                        "source": "Global Disaster Awareness and Coordination System, GDACS",
                    },
                )
            if len(items) < page_size:
                return
        raise ValueError("discovery page bound reached")

    def nwps(self, feed, site, archive=None):
        mode = "historical" if archive is not None else "live"

        def source(url, name):
            if archive is None:
                return self.fetch(url)
            directory, expected = archive
            with gzip.open(directory / (name + ".json.gz"), "rb") as f:
                body = f.read(8 * 1024 * 1024 + 1)
            digest = fingerprint(body)
            if len(body) > 8 * 1024 * 1024 or digest != expected[name]:
                raise ValueError("archive integrity check failed")
            self.db.execute(
                "insert into public.source_payloads(organization_id,hash,body) values(%s,%s,%s) on conflict do nothing",
                (self.org, digest, body),
            )
            return json.loads(body), digest

        if not site.isalnum() or len(site) > 10:
            raise ValueError("invalid station")
        url = "https://api.water.noaa.gov/nwps/v1/gauges/" + site.lower()
        station, meta = source(url, "station")
        if station["lid"].lower() != site.lower():
            raise ValueError("station identity mismatch")
        self.item(
            feed,
            site + "/metadata",
            meta,
            mode,
            meta,
            {
                "title": station["name"],
                "datums": station.get("datums"),
                "latitude": station["latitude"],
                "longitude": station["longitude"],
                "source": "NOAA NWPS",
            },
        )
        data, digest = source(url + "/stageflow", "stageflow")
        for kind in ("observed", "forecast"):
            series = data[kind]
            if not isinstance(series["data"], list):
                raise TypeError("invalid NWPS series")
            revision = (
                fingerprint(
                    json.dumps(series, sort_keys=True, separators=(",", ":")).encode()
                )
                + "/"
                + meta
            )
            points = [
                p
                for p in series["data"]
                if isinstance(p.get("validTime"), str) and p.get("primary") is not None
            ]
            representative = (max if kind == "observed" else min)(
                points, key=lambda p: p["validTime"], default=None
            )
            self.item(
                feed,
                site + "/" + kind,
                revision,
                mode,
                digest,
                {
                    "title": station["name"] + " " + kind,
                    "issued_time": series.get("issuedTime"),
                    "units": series.get("primaryUnits"),
                    "station_hash": meta,
                    "count": len(series["data"]),
                    "points": series["data"],
                    "sample": representative,
                    "coverage": station["name"],
                    "source": "NOAA NWPS",
                    "road_impact_mapping": "unsupported",
                },
            )

    def collect(self, feed, operation):
        failure = None
        with self.db.transaction():
            self.db.execute(
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                (str(self.org) + feed,),
            )
            try:
                with self.db.transaction():
                    operation()
            except (
                ValueError,
                KeyError,
                TypeError,
                httpx.HTTPError,
                psycopg.Error,
                OSError,
            ) as exc:
                failure = exc
                self.db.execute(
                    "insert into public.source_health values(%s,%s,clock_timestamp(),null,%s) on conflict(organization_id,feed) do update set last_attempt=excluded.last_attempt,failure=excluded.failure",
                    (self.org, feed, type(exc).__name__),
                )
            else:
                self.db.execute(
                    "insert into public.source_health values(%s,%s,clock_timestamp(),clock_timestamp(),null) on conflict(organization_id,feed) do update set last_attempt=excluded.last_attempt,last_success=excluded.last_success,failure=null",
                    (self.org, feed),
                )
        if failure is not None:
            raise failure
