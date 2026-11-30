import csv from "../../../regions/robert-v1/setup.csv?raw";
import geo from "../../../regions/robert-v1/locations.geojson?raw";
export { csv, geo };
export const bounds = {
  travel_percent: [25, 400, "percent"],
  inspection_s: [1, 600, "s"],
  people: [1, 500, "people"],
  throughput_ml_h: [1, 500000, "mL/h"],
  stock_ml: [1, 500000, "mL"],
} as const;
export type Key = keyof typeof bounds;
export const keys = Object.keys(bounds) as Key[];
export const categories = [
  "measured",
  "sourced estimate",
  "operator supplied",
  "exercise assumption",
  "unknown",
];
export type Entry = {
  value: string;
  unit: string;
  provenance: string;
  source: string;
  date: string;
};
export type Settings = Record<Key, Entry>;
export function issue(k: Key, v: Entry) {
  const [lo, hi, unit] = bounds[k];
  if (v.provenance === "unknown") return "unknown";
  if (
    !categories.includes(v.provenance) ||
    !v.source.trim() ||
    v.source.length > 200
  )
    return "source required";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(v.date) ||
    !Number.isFinite(Date.parse(v.date)) ||
    new Date(v.date).toISOString().slice(0, 10) !== v.date
  )
    return "invalid source date";
  if (
    v.unit !== unit ||
    !/^\d{1,6}$/.test(v.value) ||
    Number(v.value) < lo ||
    Number(v.value) > hi
  )
    return "requires " + lo + "–" + hi + " " + unit;
  return "";
}
export function readCsv(text: string): Settings {
  const [header, ...rows] = text.trim().split(/\r?\n/);
  if (header !== "input,value,unit,provenance,source,date")
    throw Error("Use the supplied six-column CSV header.");
  const result: Partial<Settings> = {};
  for (const row of rows) {
    const tokens = row
      .match(/("(?:[^"]|"")*"|[^",]*)(?:,|$)/g)
      ?.filter(Boolean);
    if (!tokens || tokens.join("") !== row)
      throw Error("Malformed CSV quoting");
    const cells = tokens.map((c) =>
      c
        .replace(/,$/, "")
        .replace(/^"(.*)"$/, "$1")
        .replaceAll('""', '"'),
    );
    if (!cells || cells.length !== 6) throw Error("Invalid CSV row");
    const [name, value, unit, provenance, source, date] = cells;
    if (!keys.includes(name as Key) || Object.hasOwn(result, name))
      throw Error("Duplicate or unsupported input");
    const key = name as Key,
      entry = { value, unit, provenance, source, date };
    const error = issue(key, entry);
    if (error && error !== "unknown") throw Error(name + " · " + error);
    result[key] = entry;
  }
  if (keys.some((k) => !result[k])) throw Error("Missing input rows");
  return result as Settings;
}
export function readLocations(text: string, prior: Settings): Settings {
  const doc = JSON.parse(text),
    reference = JSON.parse(geo),
    result = { ...prior };
  if (doc.type !== "FeatureCollection" || doc.features?.length !== 3)
    throw Error("Three mapped staging locations are required.");
  for (const expected of reference.features) {
    const f = doc.features.find(
      (item: typeof expected) =>
        item.properties?.role === expected.properties.role,
    );
    if (
      f?.type !== "Feature" ||
      f.properties.node !== expected.properties.node ||
      f.geometry?.type !== "Point" ||
      JSON.stringify(f.geometry.coordinates) !==
        JSON.stringify(expected.geometry.coordinates)
    )
      throw Error("Location does not match the locked regional road entrance.");
    const input = f.properties.input,
      key = expected.properties.input.key as Key;
    if (input?.key !== key || typeof input.source !== "string")
      throw Error("Missing site input");
    const entry = {
      value: String(input.value),
      unit: input.unit,
      source: input.source,
      provenance: input.provenance,
      date: input.date,
    };
    const error = issue(key, entry);
    if (error && error !== "unknown") throw Error(key + " · " + error);
    result[key] = entry;
  }
  return result;
}
