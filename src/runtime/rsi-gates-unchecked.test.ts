// The RSI loop must not report a version gate as current when gh could not check it.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const WORKFLOW = fileURLToPath(new URL("../../workflows/rsi.workflow.js", import.meta.url));
let root = "";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "truffle-rsi-"));
  for (const d of ["workflows", "eval", "bin"]) mkdirSync(join(root, d));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  copyFileSync(WORKFLOW, join(root, "workflows", "rsi.workflow.js"));
  writeFileSync(join(root, "eval", "eval.mjs"), 'console.log("PASS: 30/30 checks passed (incl. live retrieval suite).");\n');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function runLoop(ghBody: string) {
  writeFileSync(join(root, "bin", "gh"), `#!/bin/sh\n${ghBody}\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${join(root, "bin")}${delimiter}${process.env.PATH ?? ""}` };
  return JSON.parse(execFileSync(process.execPath, [join(root, "workflows", "rsi.workflow.js")], { env, encoding: "utf8" }));
}

describe("rsi workflow: version gates gh could not check", () => {
  it("does not call the pins current when every gh call failed", () => {
    const out = runLoop("exit 1");
    expect(out.proposed_diff.action).toBe("none");
    expect(out.proposed_diff.summary).not.toMatch(/pins current/);
    expect(out.proposed_diff.summary).toMatch(/UNKNOWN.*typesense\/typesense/);
  });

  it("names the unchecked engines beside a real drift", () => {
    const out = runLoop('case "$2" in\n  *meilisearch*) echo v99.0.0 ;;\n  *) exit 1 ;;\nesac');
    expect(out.proposed_diff.action).toBe("propose-version-bump");
    expect(out.proposed_diff.details.join("\n")).toMatch(/typesense\/typesense: latest version not checked/);
  });

  it("still says the pins are current when every gate was checked", () => {
    const out = runLoop('case "$2" in\n  *meilisearch*) echo v1.28 ;;\n  *typesense*) echo v28 ;;\n  *) echo v0.8.0 ;;\nesac');
    expect(out.proposed_diff.summary).toMatch(/pins current/);
  });
});
