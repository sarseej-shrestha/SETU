# Source Register

2026-11-28. The organizer describes college eligibility and advisor requirements. Public results from earlier competitions cannot substantiate December competitor capabilities. [Official program](https://www.nexusla.org/programs/tech-cup)

[[00-Home]]

## Provider access checked November 29, 2026

The three requests below returned JSON with HTTP success. Reproduce each with `curl --fail --silent --show-error "$url" -o payload.json` and `shasum -a 256 payload.json`. These hashes identify the responses inspected. Later requests can return revised bytes.

| Source and request | Observation | SHA-256 |
|---|---|---|
| [Global Disaster Awareness and Coordination System, GDACS](https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=FL&fromdate=2023-04-11&todate=2023-10-11&pagesize=2&pagenumber=1) | Historical search. Two FL event/episode pairs, 1102258/1 and 1102204/2. | a74d9a2c22a20d2c57e7aaeab1a6a7cf3b52db9805faf27723e0693acb485829 |
| [NOAA NWPS station metadata](https://api.water.noaa.gov/nwps/v1/gauges/robl1) | ROBL1, Tangipahoa River at Robert, USGS 07375500. | 4350c2c1a7f2753e15054fdb4ebdc23277b64565ec01b2daa885d516f9ee0f1a |
| [NOAA NWPS station stage and flow](https://api.water.noaa.gov/nwps/v1/gauges/robl1/stageflow) | 2,870 observations with issuance 2026-11-29T04:30:00Z and 20 forecast samples issued 2026-11-28T15:11:00Z. Both primary series report stage in feet. | 03fa5727a1bbc5fc1eaef8f71269a88f9c90c99a0c805deca6b81618252c8e09 |

GDACS describes 100-record pages, chronological queries and cached collections. The adapter must preserve event type, event identity and episode revision across page boundaries and updates. [Provider quick start](https://www.gdacs.org/Documents/2025/GDACS_API_quickstart_v2.pdf)

NWPS distinguishes official forecasts from experimental guidance and describes limited historical availability. Preserve issuance snapshots during collection. No local mapping from station stage to road restrictions has been verified. [NOAA service description](https://water.noaa.gov/about/api)

The organizer's college-track page and linked application were checked again on November 29. A weighted scorecard and current competitor submission artifacts remain unavailable in the materials inspected. [College track](https://www.nexusla.org/programs/tech-cup)

November 29. Copernicus Emergency Management Service GFM, distributed through EODC STAC. Scene ENSEMBLE_FLOOD_20240227T000235_VV_NA020M_E087N024T3 covers the inspected Tangipahoa sector. The 20 m source window had 680 valid pixels and 14 eligible pixels after reference-water and exclusion masks. Zero eligible pixels were classified flooded. An adjacent acquisition in the same tile had no valid flood pixels at this location. In both cases roads remain unassessed. The checked summary and three asset hashes are in evaluation/evidence/tangipahoa-gfm-20240227.json. [Provider collection and acquisition](https://stac.eodc.eu/api/v1/collections/GFM/items/ENSEMBLE_FLOOD_20240227T000235_VV_NA020M_E087N024T3) · [Provider access guide](https://docs.eodc.eu/tutorials/download_gfm_python.html)
