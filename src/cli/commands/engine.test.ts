import { describe, it, expect, vi, afterEach } from "vitest";
import { Command } from "commander";
import { registerEngineCommand } from "./engine.js";

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

async function select(...args: string[]): Promise<{ out: string; err: string }> {
  let out = "";
  let err = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  const program = new Command();
  registerEngineCommand(program);
  await program.parseAsync(["node", "truffle", "engine", "select", ...args]);
  return { out, err };
}

describe("truffle engine select --corpus-size", () => {
  it("rejects a size it cannot read instead of answering for 0 docs", async () => {
    const { out, err } = await select("--corpus-size", "500,000", "--offline");
    expect(out).toBe("");
    expect(err).toMatch(/--corpus-size must be a plain number/);
    expect(process.exitCode).toBe(1);
  });

  it("still answers for a plain number", async () => {
    const { out } = await select("--corpus-size", "500000", "--multitenant", "--json");
    expect(JSON.parse(out).engine).toBe("typesense");
  });
});
