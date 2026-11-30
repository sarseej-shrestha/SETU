"""One optional feed polling thread in the persistent worker, with a separate scoped login."""

import logging
import os
import time
from datetime import UTC, datetime, timedelta
from threading import Thread
from typing import Literal
from uuid import UUID

import httpx
import psycopg
from pydantic import Field, TypeAdapter
from setu.contracts.water import Contract

from .feeds import Collector


class Feed(Contract):
    org: UUID
    provider: Literal["gdacs", "nwps"]
    station: str = Field(default="", pattern="^[A-Za-z0-9]{0,10}$")
    interval_s: int = Field(ge=60, le=86400)


def poll(db, http, feed):
    key = (
        "GDACS/discovery"
        if feed.provider == "gdacs"
        else "NWPS/" + feed.station.upper()
    )
    c = Collector(db, http, feed.org)
    # Independent schedulers serialize due-time checks. A crashed process loses its
    # session lock. Solves use a different connection and continue during provider I/O.
    lock = (str(feed.org) + "/schedule/" + key,)
    if not db.execute(
        "select pg_try_advisory_lock(hashtextextended(%s,0))", lock
    ).fetchone()[0]:
        return
    try:
        last = db.execute(
            "select last_attempt,last_success from public.source_health where organization_id=%s and feed=%s",
            (feed.org, key),
        ).fetchone()
        now = datetime.now(UTC)
        if last and (now - last[0]).total_seconds() < feed.interval_s:
            return
        if feed.provider == "nwps":
            c.collect(key, lambda: c.nwps(key, feed.station.upper()))
        else:
            start = (last[1] if last and last[1] else now).astimezone(
                UTC
            ).date() - timedelta(days=2)
            c.collect(
                key,
                lambda: c.gdacs(key, start.isoformat(), now.date().isoformat(), "live"),
            )
    finally:
        db.execute("select pg_advisory_unlock(hashtextextended(%s,0))", lock)


def start_configured_feeds():
    settings = os.environ.get("SETU_FEEDS")
    if not settings:
        return
    feeds = TypeAdapter(tuple[Feed, ...]).validate_json(settings)
    if any(f.provider == "nwps" and not f.station for f in feeds):
        raise ValueError("NWPS station required")
    dsn = os.environ["SETU_INGEST_DSN"]

    def loop():
        with httpx.Client(timeout=15, follow_redirects=True) as http:
            while True:
                for feed in feeds:
                    try:
                        with psycopg.connect(dsn, autocommit=True) as db:
                            poll(db, http, feed)
                    except (ValueError, KeyError, TypeError, httpx.HTTPError, psycopg.Error, OSError) as exc:
                        logging.getLogger(__name__).warning(
                            "Feed poll failed for %s (%s)",
                            feed.provider,
                            type(exc).__name__,
                        )
                time.sleep(15)

    Thread(target=loop, name="source-collection", daemon=True).start()
