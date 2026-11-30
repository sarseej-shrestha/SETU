"""Install reviewed district inputs for one incident revision in a single DB transaction.

The operator supplies explicit site/origin allocation, routes, clock and resource
identities. Reports and forecasts cannot mutate restrictions through this command.
"""

import argparse
import json
import os
from datetime import datetime
from math import ceil, floor
from pathlib import Path
from uuid import UUID, uuid5

import psycopg
from psycopg.types.json import Jsonb
from setu.geospatial.region import validate
from setu.planner.policies import validate as validate_case
from setu.planner.wire import PlannerInput
from setu.worker.revision import engine_revision


def prepare(db, org, incident, expected, bundle, params):
    validate(bundle)
    pack = bundle["pack"]
    spec = PlannerInput.model_validate_json(json.dumps(params["planner"]))
    case = spec.case()
    validate_case(case)
    if pack["district"] != spec.district or not all(
        pack["capabilities"].get(key)
        for key in ("validated_times", "water_capacity", "demand")
    ):
        raise ValueError("missing validated regional inputs")
    if not pack["source"].get("attribution") or not pack["source"].get("sha256"):
        raise ValueError("missing source provenance")
    roads = {e["id"]: e for e in pack["edges"]}
    for edge in spec.edges:
        r = roads[edge.id]
        if (edge.start, edge.end, edge.mode, edge.seconds) != (
            r["start"],
            r["end"],
            r["mode"],
            r["travel_s"],
        ):
            raise ValueError("regional edge mismatch")
    if any(
        node not in pack["nodes"]
        for node in [spec.depot, *spec.safe_wait, *(c.node for c in spec.crews)]
    ):
        raise ValueError("unknown resource or waiting location")
    sites = {s["id"]: s for s in pack["sites"] if s.get("service") == "water"}
    demand = {d["id"]: d for d in pack["demand"]}
    allocation = params["allocated_sites"]
    if (
        set(allocation) != set(demand)
        or len(set(allocation.values())) != len(allocation)
        or {s.origin for s in spec.services} != set(demand)
    ):
        raise ValueError("requires one exclusive site per nonoverlapping origin")
    for site in spec.services:
        data = sites[allocation[site.origin]]
        if (site.people, site.initial_ml, site.throughput_ml_h) != (
            demand[site.origin]["people"],
            data["stock_ml"],
            data["throughput_ml_h"],
        ):
            raise ValueError("site demand or capacity mismatch")
        if data["staff"] == 0 and site.throughput_ml_h > 0:
            raise ValueError("unstaffed capacity")
        if any(
            not any(op[0] <= lo < hi <= op[1] for op in data["operating_intervals"])
            for lo, hi in site.reachable
        ):
            raise ValueError("service outside operating interval")
    for action in spec.actions:
        if action.kind == "respond":
            site = sites[allocation[action.target]]
            if (
                action.target_node != site["entrance"]
                or action.duration_s < site["setup_s"]
            ):
                raise ValueError("invalid delivery entrance or setup")
    if not params.get("access_provenance"):
        raise ValueError("missing reachability assessment")
    planning = datetime.fromisoformat(params["planning_clock"])
    valid = datetime.fromisoformat(params["valid_until"])
    if planning.utcoffset() is None or valid.utcoffset() is None or valid <= planning:
        raise ValueError("invalid validity interval")
    bindings = {k: str(UUID(v)) for k, v in params["resource_bindings"].items()}
    if set(bindings) != {c.id for c in spec.crews} or len(
        set(bindings.values())
    ) != len(bindings):
        raise ValueError("invalid crew bindings")
    lot = UUID(params["lot_id"])
    row = db.execute(
        "select revision from public.incidents where organization_id=%s and id=%s for update",
        (org, incident),
    ).fetchone()
    if row != (expected,):
        raise ValueError("stale_revision")
    region = db.execute(
        "select id from public.region_versions where organization_id=%s and checksum=%s",
        (org, bundle["checksum"]),
    ).fetchone()
    if region is None:
        raise ValueError("publish the validated region version first")
    # Resources and physical stock are provisioned by the organization. A new
    # forecast or planning input may never reset an actual stock balance.
    for crew in params["planner"]["crews"]:
        existing = db.execute(
            "select record from public.resources where organization_id=%s and incident_id=%s and id=%s for share",
            (org, incident, bindings[crew["id"]]),
        ).fetchone()
        if not existing or existing[0].get("crew") != crew:
            raise ValueError("resource state mismatch")
    stock = db.execute(
        "select physical_ml from public.stock_lots where organization_id=%s and incident_id=%s and id=%s for share",
        (org, incident, lot),
    ).fetchone()
    if not stock:
        raise ValueError("missing lot")
    reserved = db.execute(
        "select coalesce(sum(reserved_ml-consumed_ml),0) from public.stock_reservations where organization_id=%s and incident_id=%s and lot_id=%s and active",
        (org, incident, lot),
    ).fetchone()[0]
    if spec.stock_ml != stock[0] - reserved:
        raise ValueError("available stock mismatch")
    for crew in spec.crews:
        latest = db.execute(
            "select max(upper(interval)) from public.resource_reservations where organization_id=%s and resource_id=%s and active and upper(interval)>%s",
            (org, bindings[crew.id], planning),
        ).fetchone()[0]
        if latest and (latest - planning).total_seconds() > crew.available_s:
            raise ValueError("commitment missing from release location/time")
    # Asset restrictions are authoritative for their entire intersection with the horizon.
    edge_keys = {uuid5(region[0], e.id): e for e in spec.edges}
    restrictions = db.execute(
        "select edge_id,lower(effective),upper(effective) from public.asset_restrictions where organization_id=%s and incident_id=%s",
        (org, incident),
    ).fetchall()
    for asset, lo, hi in restrictions:
        start = max(0, floor((lo - planning).total_seconds())) if lo else 0
        end = (
            min(spec.horizon_s, ceil((hi - planning).total_seconds()))
            if hi
            else spec.horizon_s
        )
        if end <= start:
            continue
        edge = edge_keys.get(asset)
        if edge is None:
            raise ValueError("unmapped effective restriction")
        if not any(a <= start and end <= b for a, b in edge.closed):
            raise ValueError("confirmed closure absent from graph")
    reviewed = db.execute(
        "select id,source_revision,payload_hash,record->>'review' from public.evidence where organization_id=%s and incident_id=%s order by id",
        (org, incident),
    ).fetchall()
    snap = dict(
        params,
        engine_revision=engine_revision(),
        region_version=str(region[0]),
        region_checksum=bundle["checksum"],
        schema_version=spec.version,
        objective_version="water.v1",
        input_revision=expected,
        resource_bindings=bindings,
        evidence_versions=[[str(v) for v in r] for r in reviewed],
    )
    db.execute(
        "insert into public.planning_inputs values(%s,%s,%s,%s) on conflict do nothing",
        (org, incident, expected, Jsonb(snap)),
    )
    prior = db.execute(
        "select snapshot from public.planning_inputs where organization_id=%s and incident_id=%s and input_revision=%s",
        (org, incident, expected),
    ).fetchone()
    if prior[0] != snap:
        raise ValueError("input revision already has a different immutable snapshot")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("org", type=UUID)
    p.add_argument("incident", type=UUID)
    p.add_argument("revision", type=int)
    p.add_argument("pack", type=Path)
    p.add_argument("inputs", type=Path)
    a = p.parse_args()
    with psycopg.connect(os.environ["SETU_ADMIN_DSN"]) as db:
        prepare(
            db,
            a.org,
            a.incident,
            a.revision,
            json.loads(a.pack.read_text()),
            json.loads(a.inputs.read_text()),
        )


if __name__ == "__main__":
    main()
