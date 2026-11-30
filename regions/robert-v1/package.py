"""Compile the attributed Robert exercise into the existing water-plan.v1 contract."""

import argparse
import json
import os
from math import ceil
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb
from pyproj import Geod
from setu.geospatial.region import validate
from setu.planner.wire import PlannerInput
from setu.worker.revision import engine_revision

HERE = Path(__file__).resolve().parent


def compile_package():
    bundle = json.loads((HERE.parent / "us-sector.json").read_text())
    validate(bundle)
    pack = bundle["pack"]
    locations = json.loads((HERE / "locations.geojson").read_text())["features"]
    nodes = {f["properties"]["role"]: f["properties"]["node"] for f in locations}
    for f in locations:
        assert f["geometry"]["coordinates"] == pack["nodes"][f["properties"]["node"]]
    depot, gauge, entrance = (
        nodes[k] for k in ("depot", "inspection", "water entrance")
    )
    geod = Geod(ellps="WGS84")
    edges = []
    link = {}
    for e in pack["edges"]:
        a, b = e["start"], e["end"]
        distance = geod.inv(*pack["nodes"][a], *pack["nodes"][b])[2]
        edges.append(
            {
                "id": e["id"],
                "start": a,
                "end": b,
                "mode": "motor",
                "seconds": max(1, ceil(distance / 5)),
                "closed": [],
            }
        )
        link[a, b] = e["id"]
    first, bridge = link[depot, gauge], link[gauge, entrance]
    assumptions = [
        "Robert regional exercise v1. OSM topology: © OpenStreetMap contributors, ODbL 1.0. Retrieved 2026-11-29. Region checksum "
        + bundle["checksum"]
        + ".",
        f"Exercise assumption: depot {depot}, inspection point {gauge}, temporary water entrance {entrance} at mapped road nodes. Physical site access, staffing and operating rights unknown.",
        "Exercise assumption: two equipped motor crews available at depot from second 0, each can inspect or carry the lot. One staffed site, no initial site stock, 600-second horizon, 300-second deadline, 500 mL/person/hour scenario rate, 20-second setup, 100% floor. Operating cost 1 inspection and 3 delivery units.",
        "Exercise assumption: directed crossing restrictions and inspection outcomes are scripted. Observation released after travel and observation duration. No probabilities. Safe waiting assumed at the three staging nodes.",
        "Measured context: ROBL1 6.41 ft, 2026-11-30T02:30Z. Historical GFM 2024-02-27: 14 eligible pixels, zero detected flood in sampled window. Local road impact mapping unknown; neither source imposes a restriction.",
        "Exercise assumption: sensitivity changes one selected input at a time to 75% or 125% (positive integer ceiling). Scenario bounds have no calibrated likelihood.",
    ]
    payload = {
        "version": "water-plan.v1",
        "district": "robert-exercise.v1",
        "depot": depot,
        "stock_ml": 10000,
        "horizon_s": 600,
        "deadline_s": 300,
        "coverage_basis_points": 10000,
        "crews": [
            {
                "id": i,
                "node": depot,
                "mode": "motor",
                "capabilities": ["deliver", "observe"],
                "available_s": 0,
                "payload_ml": 10000,
            }
            for i in ("a", "b")
        ],
        "edges": edges,
        "routes": [
            {"origin": depot, "destination": gauge, "paths": [[first]]},
            {"origin": depot, "destination": entrance, "paths": [[first, bridge]]},
        ],
        "safe_wait": list(nodes.values()),
        "services": [
            {
                "origin": "reception",
                "people": 80,
                "rate_ml_h": 500,
                "throughput_ml_h": 40000,
                "initial_ml": 0,
                "reachable": [[0, 600]],
            }
        ],
        "actions": [
            {
                "id": "water",
                "kind": "respond",
                "target_node": entrance,
                "target": "reception",
                "required": "deliver",
                "duration_s": 20,
                "load_ml": 10000,
                "cost": 3,
            },
            {
                "id": "inspect",
                "kind": "inspect",
                "target_node": gauge,
                "target": "crossing",
                "required": "observe",
                "duration_s": 60,
                "load_ml": 0,
                "cost": 1,
            },
        ],
        "worlds": [
            {"id": "clear", "closures": [], "outcomes": ["clear"]},
            {
                "id": "restricted",
                "closures": [[bridge, 0, 600]],
                "outcomes": ["restricted"],
            },
        ],
        "access_groups": [[bridge]],
        "assumptions": assumptions,
    }
    PlannerInput.model_validate_json(json.dumps(payload)).case()
    return payload


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--install", action="store_true")
    args = ap.parse_args()
    p = compile_package()
    if args.install:
        with psycopg.connect(os.environ["SETU_ADMIN_DSN"]) as db:
            db.execute(
                "insert into setu_private.exercise_templates values(%s,%s,%s) on conflict(name) do update set planner=excluded.planner,engine_revision=excluded.engine_revision",
                ("robert.v1", engine_revision(), Jsonb(p)),
            )
    else:
        print(json.dumps(p, indent=2))
