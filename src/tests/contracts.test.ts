import { expect, it } from "vitest";
import { readOperationalRecord } from "../lib/contracts/operational";
const id = "044b05cb-e234-4134-b53d-9f05479caaee";
const incident = {
  kind: "incident",
  version: "setu.v1",
  organization_id: id,
  incident_id: id,
  id,
  revision: 1,
  title: "District",
  timezone: "America/Chicago",
  mode: "exercise",
};
it("reads the versioned incident and rejects wrong versions, IDs and hidden fields", () => {
  expect(readOperationalRecord({ record: incident })).toEqual(incident);
  for (const patch of [
    { version: "v0" },
    { organization_id: "unknown" },
    { revision: 0 },
    { hidden_truth: 1 },
  ])
    expect(() =>
      readOperationalRecord({ record: { ...incident, ...patch } }),
    ).toThrow();
});
