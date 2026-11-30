import { describe, expect, it } from "vitest";
import { csv, geo, issue, readCsv, readLocations } from "./regionalInputs";
describe("Robert incident setup", () => {
  it("validates supplied templates and preserves source labels", () => {
    const settings = readCsv(csv);
    expect(issue("people", settings.people)).toBe("");
    expect(readLocations(geo, settings).stock_ml.provenance).toBe(
      "exercise assumption",
    );
  });
  it("retains unknown inputs and rejects duplicates and impossible dates", () => {
    expect(
      issue(
        "people",
        readCsv(csv.replace("80,people,exercise assumption", ",people,unknown"))
          .people,
      ),
    ).toBe("unknown");
    expect(() => readCsv(csv + csv)).toThrow();
    expect(() => readCsv(csv.replace("2026-11-30", "2026-02-30"))).toThrow();
  });
  it("rejects misplaced sites and applies site-specific quantities", () => {
    expect(() =>
      readLocations(geo.replace("-90.358741", "90.358741"), readCsv(csv)),
    ).toThrow();
    expect(
      readLocations(
        geo.replace('"value": 10000', '"value": 12000'),
        readCsv(csv),
      ).stock_ml.value,
    ).toBe("12000");
  });
});
