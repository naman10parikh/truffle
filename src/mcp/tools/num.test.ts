// num.test.ts: a count sent as text is read whole or refused, never cut short.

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
});
