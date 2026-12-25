// The RSI loop must not call the eval clean when the retrieval checks were skipped because the engine was down.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
let root = "";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "truffle-rsi-"));
  for (const d of ["workflows", "eval", "bin"]) mkdirSync(join(root, d));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  copyFileSync(join(REPO, "workflows", "rsi.workflow.js"), join(root, "workflows", "rsi.workflow.js"));
  writeFileSync(join(root, "bin", "gh"), "#!/bin/sh\necho v99.0.0\n", { mode: 0o755 });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function runLoop(lastLine: string) {
  writeFileSync(join(root, "eval", "eval.mjs"), `console.log(${JSON.stringify(lastLine)});\n`);
  const env = { ...process.env, PATH: `${join(root, "bin")}${delimiter}${process.env.PATH ?? ""}` };
  return JSON.parse(execFileSync(process.execPath, [join(root, "workflows", "rsi.workflow.js")], { env, encoding: "utf8" }));
}

describe("rsi workflow: eval verdict in a bump proposal", () => {
  it("is incomplete, not clean, when retrieval was skipped", () => {
    // The words the loop looks for are the ones eval.mjs really prints.
    expect(readFileSync(join(REPO, "eval", "eval.mjs"), "utf8")).toContain("retrieval skipped");
    const out = runLoop("PASS: 16/16 checks passed (decision+L1 only; retrieval skipped, engine down).");
    expect(out.eval_verdict.pass).toBeNull();
    expect(out.proposed_diff.action).toBe("propose-version-bump");
    expect(out.proposed_diff.summary).not.toMatch(/this run: clean/);
    expect(out.proposed_diff.summary).toMatch(/do NOT bump/);
  });

  it("is still clean when the live retrieval suite ran and passed", () => {
    const out = runLoop("PASS: 30/30 checks passed (incl. live retrieval suite).");
    expect(out.eval_verdict.pass).toBe(true);
    expect(out.proposed_diff.summary).toMatch(/this run: clean/);
  });
});
