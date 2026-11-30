"""Publish two attributed road packs; verify transactional planning input preparation."""

import json
import os
import subprocess
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4, uuid5

import psycopg
from psycopg.types.json import Jsonb
from setu.geospatial.region import checksum, validate
from setu.worker.import_inputs import prepare

root = Path(__file__).resolve().parents[2]
cfg = json.loads(
    subprocess.check_output(
        [os.environ.get("SUPABASE_CLI", "supabase"), "status", "-o", "json"],
        stderr=subprocess.DEVNULL,
    )
)
assert cfg["API_URL"] == "http://127.0.0.1:54321"
org, incident, lot = uuid4(), uuid4(), uuid4()
with psycopg.connect(cfg["DB_URL"]) as db:
    db.execute(
        "insert into public.organizations values(%s,'Regional validation exercise')",
        (org,),
    )
    for name in ("us-sector", "np-sector"):
        b = json.loads((root / f"regions/{name}.json").read_text())
        validate(b)
        db.execute(
            "insert into public.region_versions(organization_id,manifest,checksum) values(%s,%s,%s)",
            (org, Jsonb(b["pack"]), b["checksum"]),
        )
    planner = json.loads(
        (root / "tests/fixtures/reference/parallel-access.json").read_text()
    )
    planner["actions"] = [a for a in planner["actions"] if a["id"] != "water2"]
    nodes = {"depot": [1, 1], "tank": [2, 2], "gauge": [1, 2], "second": [2, 1]}
    shape = {"type": "Polygon", "coordinates": [[[1, 1], [1.1, 1], [1.1, 1.1], [1, 1]]]}
    pack = {
        "version": "region.v1",
        "district": planner["district"],
        "timezone": "UTC",
        "crs": "OGC:CRS84",
        "bounds": [0, 0, 3, 3],
        "nodes": nodes,
        "source": {
            "attribution": "Regional contract test exercise",
            "sha256": checksum(planner),
        },
        "edges": [{**e, "travel_s": e["seconds"]} for e in planner["edges"]],
        "sites": [
            {
                "id": "station",
                "entrance": "tank",
                "service": "water",
                "provenance": "exercise",
                "stock_ml": 0,
                "throughput_ml_h": 3600,
                "staff": 1,
                "setup_s": 5,
                "operating_intervals": [[0, 60]],
            }
        ],
        "demand": [
            {
                "id": "village",
                "node": "tank",
                "people": 10,
                "footprint": shape,
                "provenance": "exercise",
                "mobility_mode": "walk",
            }
        ],
        "capabilities": {
            "validated_times": True,
            "water_capacity": True,
            "demand": True,
        },
    }
    bundle = {"pack": pack, "checksum": checksum(pack)}
    validate(bundle)
    version = db.execute(
        "insert into public.region_versions(organization_id,manifest,checksum) values(%s,%s,%s) returning id",
        (org, Jsonb(pack), bundle["checksum"]),
    ).fetchone()[0]
    db.execute(
        "insert into public.incidents(organization_id,id,title,timezone,mode) values(%s,%s,'Import exercise','UTC','exercise')",
        (org, incident),
    )
    db.execute(
        "insert into public.incident_revisions values(%s,%s,1,now(),'created')",
        (org, incident),
    )
    now = datetime.now(UTC)
    bindings = {c["id"]: str(uuid4()) for c in planner["crews"]}
    for c in planner["crews"]:
        db.execute(
            "insert into public.resources values(%s,%s,%s,%s)",
            (org, incident, bindings[c["id"]], Jsonb({"crew": c})),
        )
    db.execute(
        "insert into public.stock_lots values(%s,%s,%s,%s)",
        (org, incident, lot, planner["stock_ml"]),
    )
    params = {
        "planner": planner,
        "allocated_sites": {"village": "station"},
        "resource_bindings": bindings,
        "access_provenance": "Approved exercise intervals",
        "planning_clock": now.isoformat(),
        "valid_until": (now + timedelta(hours=1)).isoformat(),
        "lot_id": str(lot),
    }
    prepare(db, org, incident, 1, bundle, params)
    prepare(db, org, incident, 1, bundle, params)
    assert (
        db.execute(
            "select count(*) from public.planning_inputs where incident_id=%s",
            (incident,),
        ).fetchone()[0]
        == 1
    )
    ev = uuid4()
    db.execute(
        "insert into public.evidence(organization_id,incident_id,id,source,source_revision,payload_hash,received_at,record) values(%s,%s,%s,'exercise','1',%s,now(),'{}')",
        (org, incident, ev, "0" * 64),
    )
    db.execute(
        "insert into public.asset_restrictions(organization_id,incident_id,id,edge_id,evidence_id,effective,reason) values(%s,%s,%s,%s,%s,tstzrange(%s,%s),'exercise closure')",
        (
            org,
            incident,
            uuid4(),
            uuid5(version, "tank"),
            ev,
            now,
            now + timedelta(seconds=9),
        ),
    )
    try:
        prepare(db, org, incident, 1, bundle, params)
    except ValueError as exc:
        assert "confirmed closure absent" in str(exc)
    else:
        raise AssertionError("restriction missing from snapshot")
print(
    "Verified both regional imports, scoped resource/stock checks, immutable retry and confirmed-closure rejection."
)
