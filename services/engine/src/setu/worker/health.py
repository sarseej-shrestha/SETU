"""Check the last successful worker polling cycle inside this container."""

from pathlib import Path
from time import time

HEARTBEAT = Path("/tmp/setu-worker-ready")


def healthy(now: float) -> bool:
    try:
        age = now - HEARTBEAT.stat().st_mtime
    except FileNotFoundError:
        return False
    return 0 <= age < 25


if __name__ == "__main__":
    raise SystemExit(0 if healthy(time()) else 1)
