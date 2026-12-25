// log-aggregate.test.ts — the run-log summary must show that an eval failed, even when its scores look perfect.

import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../scripts/log-aggregate.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "truffle-aggregate-"));

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("scripts/log-aggregate.mjs", () => {
  it("shows FAIL for an eval whose class check failed with perfect scores", () => {
    const detail = "eval --suite version-bump: FAIL (4/5 class checks, 0 regressions)";
    mkdirSync(join(dir, "logs"));
    writeFileSync(
      join(dir, "logs", "runs.jsonl"),
      JSON.stringify({ ts: "2026-01-01T00:00:00.000Z", kind: "eval", suite: "version-bump", recall_at_10: 1, mrr: 1, hit_rate: 1, regressions: 0, detail }) + "\n",
    );
    const text = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
    expect(text.stdout).toContain("FAIL (4/5 class checks");
    const json = spawnSync(process.execPath, [SCRIPT, "--json"], { cwd: dir, encoding: "utf8" });
    const summary = JSON.parse(json.stdout) as { latest_eval_by_suite: Record<string, { detail?: string }> };
    expect(summary.latest_eval_by_suite["version-bump"]!.detail).toBe(detail);
  });
});
