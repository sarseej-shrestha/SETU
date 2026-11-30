import json
from pathlib import Path

import pytest
from setu.geospatial.region import checksum, validate

ROOT = Path(__file__).resolve().parents[1] / "regions"


@pytest.mark.parametrize("name,expected", [("us", 3), ("np", 6)])
def test_both_sectors(name, expected):
    assert (
        validate(json.loads((ROOT / f"{name}-sector.json").read_text()))["components"]
        == expected
    )


@pytest.mark.parametrize("problem", ["coordinate", "entrance", "origin", "checksum"])
def test_invalid_pack(problem):
    b = json.loads((ROOT / "us-sector.json").read_text())
    p = b["pack"]
    node = next(iter(p["nodes"]))
    if problem == "coordinate":
        p["nodes"][node].reverse()
    if problem == "entrance":
        p["sites"].append({"entrance": "absent"})
    if problem == "origin":
        p["demand"] = [{"node": node}] * 2
    b["checksum"] = checksum(p) if problem != "checksum" else ""
    with pytest.raises(ValueError):
        validate(b)
