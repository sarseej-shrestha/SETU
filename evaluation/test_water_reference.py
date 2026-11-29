import json
from fractions import Fraction
from pathlib import Path

import pytest
from pydantic import ValidationError
from setu.contracts.water import WaterCase
from water_reference import unmet_people_hours


@pytest.fixture
def case():
    return json.loads(
        (
            Path(__file__).resolve().parents[1] / "tests/fixtures/reference/water.json"
        ).read_text()
    )


def loss(data):
    return unmet_people_hours(WaterCase.model_validate_json(json.dumps(data)))


def test_depletion(case):
    assert loss(case) == Fraction(25, 2)


def test_capacity(case):
    case["sites"][0]["stock_ml"] = 50000
    assert loss(case) == 10


def test_delay(case):
    case["allocations"][0]["start_s"] = 5400
    assert loss(case) == Fraction(35, 2)


def test_no_access(case):
    case["allocations"] = []
    assert loss(case) == 20


@pytest.mark.parametrize("field", ["origins", "sites", "allocations"])
def test_duplicate(case, field):
    case[field] *= 2
    with pytest.raises(ValidationError):
        loss(case)
