// fusion-duplicates.test.ts: an id repeated inside one list contributes once, at its best rank.

import { describe, it, expect } from "vitest";
import { rrf, tieredFuse } from "./fusion.js";

describe("rrf with a repeated id in one list", () => {
  it("keeps the order of a single list and scores the repeat once", () => {
    const fused = rrf([["b", "a", "a"]]);
    expect(fused.map((h) => h.id)).toEqual(["b", "a"]);
    expect(fused[1]!.score).toBeCloseTo(1 / 62, 10);
  });

  it("holds for tieredFuse, which starts from rrf", () => {
    expect(tieredFuse([["b", "a", "a"]], []).map((h) => h.id)).toEqual(["b", "a"]);
  });
});
