// tenant-key.test.ts: a blank tenant filter is refused, never reported as server-enforced.

import { describe, it, expect } from "vitest";
import { TOOL_BY_NAME } from "./index.js";

describe("truffle_tenant_key with a blank filter", () => {
  const tool = TOOL_BY_NAME.get("truffle_tenant_key")!;

  it("throws for an empty or whitespace-only filter on both engines", () => {
    for (const engine of ["meili", "typesense"]) {
      for (const filter of ["", "   "]) {
        expect(() => tool.handler({ filter, engine })).toThrow(/non-empty/);
      }
    }
  });

  it("still accepts a real predicate", () => {
    const r = tool.handler({ filter: "tenant_id = 42", engine: "meili" }) as { filter: string };
    expect(r.filter).toBe("tenant_id = 42");
  });
});
