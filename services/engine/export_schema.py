"""Run from the repository root with the locked engine environment."""
import json
from setu.contracts.water import WaterCase

print(json.dumps({"$schema": "https://json-schema.org/draft/2020-12/schema",
                  **WaterCase.model_json_schema()}, indent=2))
