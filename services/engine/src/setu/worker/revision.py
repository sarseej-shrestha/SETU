from hashlib import sha256
from pathlib import Path


def engine_revision():
    root = Path(__file__).resolve().parents[1]
    digest = sha256()
    for package in ("contracts", "planner", "worker"):
        for path in sorted((root / package).glob("*.py")):
            digest.update(
                path.relative_to(root).as_posix().encode()
                + b"\0"
                + path.read_bytes()
                + b"\0"
            )
    return digest.hexdigest()
