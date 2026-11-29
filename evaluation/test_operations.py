import json
from uuid import UUID

import pytest
from pydantic import ValidationError
from setu.contracts.operations import Incident, SolveSnapshot, Window

ID = str(UUID(int=1))
INCIDENT = {
    "kind": "incident",
    "version": "setu.v1",
    "organization_id": ID,
    "incident_id": ID,
    "id": ID,
    "revision": 1,
    "title": "District",
    "timezone": "America/Chicago",
    "mode": "exercise",
}
SNAPSHOT = {
    "version": "snapshot.v1",
    "incident": INCIDENT,
    "region_version": ID,
    "engine_revision": "v1",
    "objective_version": "water.v1",
    "planning_clock": "2026-11-29T00:00:00Z",
    "horizon_s": 43200,
    "inputs": [],
    "candidate_routes": [],
    "assumptions": [],
}


def test_hash_stability():
    snapshot = SolveSnapshot.model_validate_json(json.dumps(SNAPSHOT))
    assert (
        SolveSnapshot.model_validate_json(snapshot.model_dump_json()).fingerprint()
        == snapshot.fingerprint()
    )
    assert (
        snapshot.model_copy(update={"horizon_s": 1}).fingerprint()
        != snapshot.fingerprint()
    )


def test_tenant_boundary():
    demand = dict(
        INCIDENT,
        kind="demand",
        organization_id=str(UUID(int=2)),
        origin_node=ID,
        people=None,
        water_ml_per_person_hour=None,
        mobility_mode="walk",
        provenance="survey",
        missing_flags=["missing"],
    )
    for field in ("title", "timezone", "mode"):
        del demand[field]
    with pytest.raises(ValidationError, match="scope mismatch"):
        SolveSnapshot.model_validate_json(json.dumps(dict(SNAPSHOT, inputs=[demand])))


def test_unknown_timezone():
    with pytest.raises(ValidationError):
        Incident.model_validate_json(
            json.dumps(dict(INCIDENT, timezone="Unknown/District"))
        )


@pytest.mark.parametrize(
    "end",
    [
        "2026-02-30T00:00:00Z",
        "2026-01-01",
        "2026-01-01T00:00:00+09:00",
        "2025-12-31T23:59:59Z",
    ],
)
def test_window(end):
    with pytest.raises(ValidationError):
        Window(start="2026-01-01T00:00:00Z", end=end)
