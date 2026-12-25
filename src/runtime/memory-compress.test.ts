// memory-compress.test.ts: recent lessons stay in LEARNINGS.md, and a second run keeps the first run's archive.

import { describe, it, expect, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../scripts/memory-compress.sh", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "truffle-compress-"));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("scripts/memory-compress.sh", () => {
  it("keeps today's entries and loses nothing over two runs in a month", () => {
    // The script finds its files from its own folder, so a copy never touches the real memory.
    const script = join(dir, "scripts", "memory-compress.sh");
    const learnings = join(dir, "memory", "LEARNINGS.md");
    const archive = join(dir, "memory", "archive");
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "memory"));
    copyFileSync(SCRIPT, script);

    const now = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const iso = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const long = `${now.toLocaleString("en-US", { month: "long" })} ${now.getDate()}, ${now.getFullYear()}`;
    const runs = [
      { word: "first", old: "## 2026-01-05 · old", fresh: `## ${iso} · new` },
      { word: "second", old: "### January 5, 2026: old", fresh: `### ${long}: new` },
    ];

    for (const { word, old, fresh } of runs) {
      const oldLines = Array.from({ length: 12 }, (_, i) => `- ${word} ${i};`).join("\n");
      writeFileSync(learnings, `${old}\n${oldLines}\n${fresh}\n- fresh lesson\n- last line, no newline`);
      execFileSync("bash", [script], { stdio: "pipe" });
      const kept = readFileSync(learnings, "utf8");
      expect(kept).toContain(fresh);
      expect(kept).toContain("- fresh lesson");
      expect(kept).toContain("- last line, no newline");
      expect(kept).not.toContain(`- ${word} 3;`);
    }

    const archived = readdirSync(archive)
      .map((f) => readFileSync(join(archive, f), "utf8"))
      .join("");
    expect(archived).toContain("- first 3;");
    expect(archived).toContain("- second 3;");
    expect(archived).not.toContain("- fresh lesson");
  });
});
