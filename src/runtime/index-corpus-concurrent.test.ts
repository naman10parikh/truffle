// src/runtime/index-corpus-concurrent.test.ts: parallel index calls must keep REPLACE semantics (never a mixed index).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexCorpus } from "./index-corpus.js";

describe("index: two calls at once", () => {
  let dirA = "";
  let dirB = "";
  const stored = new Set<string>();

  beforeEach(() => {
    dirA = mkdtempSync(join(tmpdir(), "truffle-a-"));
    dirB = mkdtempSync(join(tmpdir(), "truffle-b-"));
    writeFileSync(join(dirA, "a1.md"), "alpha");
    writeFileSync(join(dirB, "b1.md"), "beta");
    stored.clear();
    // A tiny in-memory Meili: DELETE clears the docs, POST /documents adds them, every task succeeds.
    vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
      if (url.endsWith("/health")) return new Response(JSON.stringify({ status: "available" }));
      if (url.includes("/tasks/")) return new Response(JSON.stringify({ status: "succeeded" }));
      if (url.endsWith("/documents")) {
        if (init?.method === "DELETE") stored.clear();
        else for (const d of JSON.parse(init?.body ?? "[]") as Array<{ id: string }>) stored.add(d.id);
      }
      return new Response(JSON.stringify({ taskUid: 1 }));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
  });

  it("leaves exactly the last corpus in the index", async () => {
    const opts = { engine: "meili", hybrid: false };
    await Promise.all([indexCorpus([dirA], opts), indexCorpus([dirB], opts)]);
    expect([...stored]).toEqual(["b1"]);
  });

  it("a failed call does not block the next one", async () => {
    const opts = { engine: "meili", hybrid: false };
    const bad = indexCorpus([join(dirA, "missing")], opts);
    const good = indexCorpus([dirB], opts);
    await expect(bad).rejects.toThrow(/not found/);
    await expect(good).resolves.toMatchObject({ indexed: 1, searchable: true });
  });
});
