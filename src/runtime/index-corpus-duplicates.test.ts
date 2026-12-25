// src/runtime/index-corpus-duplicates.test.ts: two docs with one id must not be reported as two indexed docs.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexCorpus } from "./index-corpus.js";

describe("index: duplicate doc ids", () => {
  let dir = "";
  let methods: string[] = [];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "truffle-dup-"));
    methods = [];
    vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
      methods.push(init?.method ?? "GET");
      if (url.endsWith("/health")) return new Response(JSON.stringify({ status: "available" }));
      if (url.includes("/tasks/")) return new Response(JSON.stringify({ status: "succeeded" }));
      return new Response(JSON.stringify({ taskUid: 1 }));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
  });

  it("refuses the corpus and deletes nothing", async () => {
    writeFileSync(join(dir, "a.md"), "---\nid: intro\ntitle: A\n---\nfirst");
    writeFileSync(join(dir, "b.md"), "---\nid: intro\ntitle: B\n---\nsecond");
    await expect(indexCorpus([dir], { engine: "meili", hybrid: false })).rejects.toThrow(/share the id "intro"/);
    expect(methods).not.toContain("DELETE");
  });
});
