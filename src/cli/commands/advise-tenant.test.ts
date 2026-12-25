// advise-tenant.test.ts — `truffle tenant key` and truffle_tenant_key never bless an empty filter or print broken JSON.

import { describe, it, expect, afterEach, vi } from "vitest";
import { Command } from "commander";
import { registerAdviseCommands } from "./advise.js";
import { TOOL_BY_NAME } from "../../mcp/tools/index.js";

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

async function tenantKey(filter: string, engine: string): Promise<{ out: string; code: unknown }> {
  let out = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  const program = new Command();
  registerAdviseCommands(program);
  await program.parseAsync(["node", "truffle", "tenant", "key", "--filter", filter, "--engine", engine, "--json"]);
  const code = process.exitCode;
  vi.restoreAllMocks();
  return { out, code };
}

/** The JSON object the guidance tells the reader to sign. */
function signedPart(guidance: string): unknown {
  return JSON.parse(/\{.*\}/.exec(guidance)![0]);
}

describe("tenant key", () => {
  it("refuses an empty filter on the CLI and over MCP", async () => {
    const r = await tenantKey("", "meili");
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(() => TOOL_BY_NAME.get("truffle_tenant_key")!.handler({ filter: " ", engine: "meili" })).toThrow(/filter/);
  });

  it("prints valid JSON for a filter that contains double quotes", async () => {
    const filter = 'tenant_id = "acme"';
    const expected = { meili: { "*": { filter } }, typesense: { filter_by: filter } };
    for (const engine of ["meili", "typesense"] as const) {
      const cli = JSON.parse((await tenantKey(filter, engine)).out) as { guidance: string };
      expect(signedPart(cli.guidance)).toEqual(expected[engine]);
      const mcp = TOOL_BY_NAME.get("truffle_tenant_key")!.handler({ filter, engine }) as { guidance: string };
      expect(signedPart(mcp.guidance)).toEqual(expected[engine]);
    }
  });
});
