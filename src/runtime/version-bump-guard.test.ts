// version-bump-guard.test.ts — the PostToolUse hook must also fire when an engine moves to the floating `latest` tag.

import { describe, it, expect, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("../../hooks/version-bump-guard.js", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "truffle-guard-"));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function runHook(image: string) {
  const file = join(dir, "docker-compose.yml");
  writeFileSync(file, `services:\n  engine:\n    image: ${image}\n`);
  return spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_input: { file_path: file } }), encoding: "utf8" });
}

describe("hooks/version-bump-guard.js", () => {
  it.each(["getmeili/meilisearch:v1.28", "getmeili/meilisearch:latest", "typesense/typesense:latest", "supabase/postgres:latest"])(
    "warns on %s",
    (image) => {
      const r = runHook(image);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain(image);
    },
  );

  it("stays silent on an image that is not a search engine", () => {
    expect(runHook("redis:latest").status).toBe(0);
  });
});
