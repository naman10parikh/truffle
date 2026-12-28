// src/mcp/tools/runtime-tools.test.ts: truffle_search must not silently drop a filter it cannot use, or misreport what it ran.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RUNTIME_TOOLS } from "./runtime-tools.js";

describe("truffle_search arguments", () => {
  const search = RUNTIME_TOOLS.find((t) => t.name === "truffle_search")!;
  let bodies: Array<Record<string, unknown>> = [];

  beforeEach(() => {
    bodies = [];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      if (url.endsWith("/health")) return new Response(JSON.stringify({ status: "available" }));
      bodies.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
      return new Response(JSON.stringify({ hits: [{ id: "d01" }] }));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a filter that is not a string instead of searching without it", async () => {
    await expect(
      Promise.resolve(search.handler({ query: "kubernetes", filter: ["category = hardware"] })),
    ).rejects.toThrow(/'filter' must be a string/);
    expect(bodies).toHaveLength(0);
  });

  it("still sends a string filter to the engine", async () => {
    await search.handler({ query: "kubernetes", filter: "category = hardware" });
    expect(bodies[0]?.filter).toBe("category = hardware");
  });

  it("asks for the default 10 hits when top is between 0 and 1, never for 0", async () => {
    await search.handler({ query: "kubernetes", top: 0.5 });
    expect(bodies[0]?.limit).toBe(10);
  });

  it("does not call a search hybrid when the query is only the name of an Object method", async () => {
    for (const query of ["constructor", "toString", "__proto__"]) {
      expect(await search.handler({ query, hybrid: true })).toMatchObject({ fusion_mode: "bm25" });
    }
    for (const body of bodies) expect(body).not.toHaveProperty("hybrid");
  });
});
