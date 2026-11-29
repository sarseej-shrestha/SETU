# Regional extracts

The Robert and Melamchi sector road extracts contain data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each pack records its API request, acquisition date and original XML hash. Boundaries describe the inspected sector of a district. Clipping excludes segments that leave the sector.

Coordinates use WGS84 longitude and latitude. Shared OSM node identities define connections. One-way, bridge, tunnel and layer metadata are preserved. This import excludes complex conditional access and supplies no surveyed motor travel times, water-site stock or population. Check capability flags before operational use.

With the engine's frozen environment and `PYTHONPATH=services/engine/src`, run `python -m setu.geospatial.region regions/us-sector.json` or `python -m setu.geospatial.region regions/np-sector.json`. For a trusted administrative import, supply `SETU_REGION_DSN` and `--publish-org "$ORG_ID"`. Repeated imports of the same checksum are idempotent.

The local overview map uses a simplified path from Natural Earth's 1:110m land polygons. Made with Natural Earth. [Source dataset](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson).
