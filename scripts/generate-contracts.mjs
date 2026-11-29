import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { compile } from "json-schema-to-typescript";

const output = execFileSync(
  process.env.UV || "uv",
  [
    "run",
    "--project",
    "services/engine",
    "--frozen",
    "python",
    "-c",
    'import json; from setu.contracts.operations import OperationalPayload; print(json.dumps({"$schema":"https://json-schema.org/draft/2020-12/schema",**OperationalPayload.model_json_schema()},indent=2))',
  ],
  {
    env: { ...process.env, PYTHONPATH: "services/engine/src" },
    encoding: "utf8",
  },
);
const schema = JSON.parse(output);
// The declaration generator implements draft-07 tuple syntax.
function adapt(node) {
  if (!node || typeof node !== "object") return;
  if (node.prefixItems) {
    node.items = node.prefixItems;
    delete node.prefixItems;
  }
  Object.values(node).forEach(adapt);
}
adapt(schema);
const types = await compile(schema, "OperationalPayload", {
  additionalProperties: false,
  maxItems: -1,
  bannerComment:
    "/* Generated from the versioned Pydantic operational contracts. */",
});
for (const [path, content] of [
  ["contracts/schema/operations.v1.json", output],
  ["contracts/generated/operations.v1.d.ts", types],
]) {
  if (process.argv.includes("--check")) {
    if ((await readFile(path, "utf8")) !== content)
      throw new Error("Contract drift in " + path);
  } else await writeFile(path, content);
}
