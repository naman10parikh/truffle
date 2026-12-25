// src/runtime/index-corpus-ids.test.ts: a doc id Meili would reject must fail BEFORE the prior corpus is deleted.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexCorpus } from "./index-corpus.js";

describe("index: invalid doc ids", () => {
  let dir = "";
  let methods: string[] = [];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "truffle-ids-"));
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

  it("refuses a file name with a space and deletes nothing", async () => {
    writeFileSync(join(dir, "Getting Started.md"), "hello");
    await expect(indexCorpus([dir], { engine: "meili", hybrid: false })).rejects.toThrow(/Getting Started/);
    expect(methods).not.toContain("DELETE");
  });
});
