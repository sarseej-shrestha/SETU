"""Versioned regional graph packs. OSM extracts describe mapped connectivity only."""

import argparse
import hashlib
import itertools
import json
import os
from pathlib import Path
from uuid import UUID
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo

import psycopg
from psycopg.types.json import Jsonb
from pyproj import Geod
from shapely.geometry import shape


def checksum(data):
    return hashlib.sha256(
        json.dumps(
            data, sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    ).hexdigest()


def build_osm(xml, *, district, timezone, bounds, source_date, source_url):
    root = ET.fromstring(xml)
    nodes = {
        n.get("id"): [float(n.get("lon")), float(n.get("lat"))]
        for n in root.findall("node")
    }
    graph = {}
    edges = []
    for way in root.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if tags.get("highway") not in {
            "primary",
            "secondary",
            "tertiary",
            "residential",
            "unclassified",
        }:
            continue
        # Complex access rules require local review before adding a motor traversal.
        if any("conditional" in t for t in tags) or any(
            tags.get(k) not in (None, "yes", "designated", "permissive")
            for k in ("access", "vehicle", "motor_vehicle", "motorcar")
        ):
            continue
        direction = tags.get(
            "oneway", "yes" if tags.get("junction") == "roundabout" else "no"
        )
        if direction not in ("yes", "1", "true", "no", "0", "false", "-1"):
            continue
        refs = [n.get("ref") for n in way.findall("nd")]
        for i, (a, b) in enumerate(itertools.pairwise(refs)):
            if a == b or any(x not in nodes for x in (a, b)):
                continue
            if not all(
                bounds[0] <= nodes[x][0] <= bounds[2]
                and bounds[1] <= nodes[x][1] <= bounds[3]
                for x in (a, b)
            ):
                continue
            for x in (a, b):
                graph[x] = nodes[x]
            directions = (
                [(b, a)]
                if direction == "-1"
                else [(a, b)]
                if direction in ("yes", "1", "true")
                else [(a, b), (b, a)]
            )
            for src, dst in directions:
                edges.append(
                    {
                        "id": f"{way.get('id')}/{i}/{src}",
                        "start": src,
                        "end": dst,
                        "mode": "motor",
                        "travel_s": None,
                        "bridge": tags.get("bridge", "no"),
                        "tunnel": tags.get("tunnel", "no"),
                        "layer": tags.get("layer", "0"),
                    }
                )
    payload = {
        "version": "region.v1",
        "district": district,
        "timezone": timezone,
        "crs": "OGC:CRS84",
        "bounds": bounds,
        "source": {
            "url": source_url,
            "access_date": source_date,
            "sha256": hashlib.sha256(xml).hexdigest(),
            "attribution": "© OpenStreetMap contributors",
            "license": "https://opendatacommons.org/licenses/odbl/1-0/",
        },
        "nodes": graph,
        "edges": edges,
        "sites": [],
        "demand": [],
        "capabilities": {
            "mapped_roads": True,
            "validated_times": False,
            "water_capacity": False,
            "demand": False,
        },
    }
    return {"checksum": checksum(payload), "pack": payload}


def validate(bundle):
    pack = bundle["pack"]
    if (
        bundle["checksum"] != checksum(pack)
        or pack["version"] != "region.v1"
        or pack["crs"] != "OGC:CRS84"
    ):
        raise ValueError("invalid pack checksum or version")
    ZoneInfo(pack["timezone"])
    w, s, e, n = pack["bounds"]
    if not -180 <= w < e <= 180 or not -90 <= s < n <= 90:
        raise ValueError("invalid district bounds")
    nodes = pack["nodes"]
    if any(not w <= x <= e or not s <= y <= n for x, y in nodes.values()):
        raise ValueError("coordinate outside district")
    neighbors = {k: set() for k in nodes}
    seen = set()
    geod = Geod(ellps="WGS84")
    for edge in pack["edges"]:
        a, b = edge["start"], edge["end"]
        if (
            edge["id"] in seen
            or a not in nodes
            or b not in nodes
            or not geod.inv(*nodes[a], *nodes[b])[2] > 0
        ):
            raise ValueError("invalid directed edge")
        seen.add(edge["id"])
        neighbors[a].add(b)
        neighbors[b].add(a)
        if edge["travel_s"] is not None and (
            type(edge["travel_s"]) != int or edge["travel_s"] <= 0
        ):
            raise ValueError("invalid travel time")
    if not seen:
        raise ValueError("missing roads")
    for site in pack["sites"]:
        if site["entrance"] not in nodes:
            raise ValueError("dangling entrance")
    origins = set()
    for origin in pack["demand"]:
        if origin["node"] in origins or origin["node"] not in nodes:
            raise ValueError("invalid demand origin")
        origins.add(origin["node"])
    if pack["capabilities"]["validated_times"] and any(
        edge["travel_s"] is None for edge in pack["edges"]
    ):
        raise ValueError("missing travel times")
    if pack["capabilities"]["water_capacity"]:
        water = [site for site in pack["sites"] if site.get("service") == "water"]
        if not water or any(
            not site.get("provenance")
            or any(
                type(site.get(key)) is not int or site[key] < 0
                for key in ("stock_ml", "throughput_ml_h", "staff", "setup_s")
            )
            or not site.get("operating_intervals")
            for site in water
        ):
            raise ValueError("unverified water capacity")
    if pack["capabilities"]["demand"]:
        if not origins:
            raise ValueError("missing demand")
        polygons = []
        for origin in pack["demand"]:
            if (
                type(origin.get("people")) is not int
                or origin["people"] <= 0
                or not origin.get("provenance")
                or not origin.get("mobility_mode")
            ):
                raise ValueError("unverified population")
            poly = shape(origin["footprint"])
            if (
                poly.geom_type not in ("Polygon", "MultiPolygon")
                or not poly.is_valid
                or poly.is_empty
                or any(poly.intersection(other).area > 0 for other in polygons)
            ):
                raise ValueError("invalid or overlapping demand footprint")
            polygons.append(poly)
    remaining = set(nodes)
    components = 0
    while remaining:
        components += 1
        queue = [remaining.pop()]
        while queue:
            linked = remaining & neighbors[queue.pop()]
            queue.extend(linked)
            remaining -= linked
    return {
        "nodes": len(nodes),
        "directed_edges": len(seen),
        "components": components,
        "capabilities": pack["capabilities"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pack", type=Path)
    parser.add_argument("--publish-org", type=UUID)
    args = parser.parse_args()
    bundle = json.loads(args.pack.read_text())
    stats = validate(bundle)
    if args.publish_org:
        with psycopg.connect(os.environ["SETU_REGION_DSN"]) as db:
            db.execute(
                "insert into public.region_versions(organization_id,manifest,checksum) values(%s,%s,%s) on conflict(organization_id,checksum) do nothing",
                (args.publish_org, Jsonb(bundle["pack"]), bundle["checksum"]),
            )
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
