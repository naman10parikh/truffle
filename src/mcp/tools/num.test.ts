// num.test.ts: a number the advice rests on is read whole or refused, as in the CLI, never cut short or ignored.

import { describe, it, expect } from "vitest";
import { TOOL_BY_NAME } from "./index.js";

describe("numeric strings in tool arguments", () => {
  const plan = (cardinality: unknown) =>
    TOOL_BY_NAME.get("truffle_facet_plan")!.handler({ field: "brand", cardinality }) as { safe: boolean };

  it("reads plain and exponent forms in full", () => {
    expect(plan("2000000").safe).toBe(false);
    expect(plan("2e6").safe).toBe(false);
  });

  it("refuses text that is not a whole number form instead of using its first digits", () => {
    for (const bad of ["2,000,000", "2M", "", null, undefined]) {
      expect(() => plan(bad)).toThrow(/must be a number/);
    }
  });

  it.each([
    ["truffle_facet_plan", { field: "brand", cardinality: 5, result_set: "2,000,000" }], // was called safe
    ["truffle_rerank_advise", { mrr_at_5: 40 }], // a percentage: was read as near-perfect, so "skip"
    ["truffle_rerank_advise", { latency_budget_ms: "80ms" }], // was ignored, so "add"
    ["truffle_engine_select", { corpus_size: -5 }],
  ])("%s refuses %j instead of advising on it", (tool, args) => {
    expect(() => TOOL_BY_NAME.get(tool)!.handler(args)).toThrow(/must be a number/);
  });

  it("still advises when an optional number is left out", () => {
    expect(TOOL_BY_NAME.get("truffle_rerank_advise")!.handler({ mrr_at_5: null })).toMatchObject({ decision: "add" });
  });
});
