"""Derive a review candidate from an actual EODC GFM item and bounded district window."""

from contextlib import ExitStack
from hashlib import sha256
from math import ceil, floor
from urllib.parse import urlparse

import numpy as np
from rasterio.features import geometry_mask
from rasterio.io import MemoryFile
from rasterio.warp import transform_geom
from rasterio.windows import Window, from_bounds
from shapely.geometry import box, mapping, shape

LAYERS = ("ensemble_flood_extent", "reference_water_mask", "exclusion_mask")


def summarize(item, aoi, load):
    if item.get("collection") != "GFM" or len(aoi) != 4:
        raise ValueError("expected a GFM item and WGS84 bounding box")
    w, s, e, n = aoi
    if not -180 <= w < e <= 180 or not -90 <= s < n <= 90:
        raise ValueError("invalid geographic bounds")
    overlap = box(*aoi).intersection(shape(item["geometry"]))
    if overlap.is_empty or overlap.area <= 0:
        raise ValueError("scene outside region")
    with ExitStack() as stack:
        bands = []
        hashes = {}
        grid = None
        for key in LAYERS:
            url = item["assets"][key]["href"]
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.hostname != "data.eodc.eu":
                raise ValueError("unsupported GFM asset host")
            data = load(url)
            hashes[key] = sha256(data).hexdigest()
            mem = stack.enter_context(MemoryFile(data))
            ds = stack.enter_context(mem.open())
            this_grid = (ds.crs, ds.transform, ds.width, ds.height)
            if grid is None:
                grid = this_grid
                geom = transform_geom("OGC:CRS84", ds.crs, mapping(overlap))
                window = from_bounds(*shape(geom).bounds, transform=ds.transform)
                left = max(0, floor(window.col_off))
                top = max(0, floor(window.row_off))
                right = min(ds.width, ceil(window.col_off + window.width))
                bottom = min(ds.height, ceil(window.row_off + window.height))
                if (
                    right <= left
                    or bottom <= top
                    or (right - left) * (bottom - top) > 262144
                ):
                    raise ValueError("empty or oversized raster window")
                window = Window(left, top, right - left, bottom - top)
                inside = geometry_mask(
                    [geom],
                    (bottom - top, right - left),
                    ds.window_transform(window),
                    invert=True,
                )
            elif grid != this_grid:
                raise ValueError("mask grid mismatch")
            bands.append(ds.read(1, window=window, masked=True))
        flood, water, exclusion = bands
        valid = inside.copy()
        for band in bands:
            valid &= ~np.ma.getmaskarray(band)
        eligible = valid & (water.data == 0) & (exclusion.data == 0)
        detected = eligible & (flood.data == 1)
        return {
            "scene": item["id"],
            "source": "Copernicus Emergency Management Service Global Flood Monitoring (GFM), EODC",
            "acquired": item["properties"]["datetime"],
            "processed": item["properties"]["processing:datetime"],
            "footprint": item["geometry"],
            "aoi_crs84": aoi,
            "crs": grid[0].to_wkt(),
            "resolution": list(ds.res),
            "window": [left, top, right - left, bottom - top],
            "asset_hashes": hashes,
            "inside_pixels": int(inside.sum()),
            "valid_pixels": int(valid.sum()),
            "eligible_pixels": int(eligible.sum()),
            "flood_pixels": int(detected.sum()) if eligible.any() else None,
            "review": "pending",
            "road_status": "unassessed",
        }


def bounded_asset(client, url):
    with client.stream("GET", url) as response:
        response.raise_for_status()
        data = bytearray()
        for part in response.iter_bytes(65536):
            if len(data) + len(part) > 16 * 1024 * 1024:
                raise ValueError("compressed asset exceeds download limit")
            data.extend(part)
    return bytes(data)
