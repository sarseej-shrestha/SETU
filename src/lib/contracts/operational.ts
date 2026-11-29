import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "../../../contracts/schema/operations.v1.json";
import type { OperationalPayload } from "../../../contracts/generated/operations.v1";

const ajv = new Ajv2020({ strict: true });
addFormats(ajv);
// OpenAPI discriminator annotations complement the JSON Schema oneOf checks.
ajv.addKeyword("discriminator");
const validate = ajv.compile<OperationalPayload>(schema);

export function readOperationalRecord(
  value: unknown,
): OperationalPayload["record"] {
  if (!validate(value))
    throw new Error(
      "Invalid operational record: " + ajv.errorsText(validate.errors),
    );
  const record = value.record;
  if ("inputs" in record) {
    const ids = new Set<string>();
    for (const input of record.inputs) {
      if (
        ids.has(input.id) ||
        input.organization_id !== record.incident.organization_id ||
        input.incident_id !== record.incident.id
      )
        throw new Error("Snapshot input scope or identity mismatch");
      ids.add(input.id);
    }
  }
  const incident =
    "inputs" in record
      ? record.incident
      : record.kind === "incident"
        ? record
        : null;
  if (incident) {
    if (incident.id !== incident.incident_id)
      throw new Error("Incident identity mismatch");
    new Intl.DateTimeFormat("en", { timeZone: incident.timezone });
  }
  return record;
}
