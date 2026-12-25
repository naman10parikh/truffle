// src/runtime/search-engine-flag.test.ts — search refuses an engine that is not wired. fetch is faked.

import { describe, it, expect, vi, afterEach } from "vitest";
import { search } from "./search.js";

describe("search --engine", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refuses an unwired engine and still serves meili", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      new Response(JSON.stringify(url.endsWith("/health") ? { status: "available" } : { hits: [{ id: "d01" }] })),
    );
    await expect(search("kubernetes", { engine: "postgres" })).rejects.toThrow(/not wired/);
    expect((await search("kubernetes", { engine: "meili" })).hits[0]?.id).toBe("d01");
  });
});
