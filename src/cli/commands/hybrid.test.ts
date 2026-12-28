import { describe, it, expect, vi, afterEach } from "vitest";
import { Command } from "commander";
import { registerHybridCommand } from "./hybrid.js";

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

async function hybrid(...args: string[]): Promise<{ out: string; err: string }> {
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
  registerHybridCommand(program);
  await program.parseAsync(["node", "truffle", "hybrid", ...args]);
  return { out, err };
}
const fuse = (...args: string[]) => hybrid("fuse", ...args);

it("truffle hybrid design refuses an engine name that is only the name of an Object method", async () => {
  const { out, err } = await hybrid("design", "--engine", "constructor");
  expect(out).toBe("");
  expect(err).toMatch(/unknown engine "constructor"/);
  expect(process.exitCode).toBe(1);
});

describe("truffle hybrid fuse input checks", () => {
  it("rejects a flat list instead of fusing its letters", async () => {
    const { out, err } = await fuse("--lists", '["doc1","doc2"]');
    expect(out).toBe("");
    expect(err).toMatch(/--lists must be a JSON array of string arrays/);
    expect(process.exitCode).toBe(1);
  });

  it("rejects a tier with no boost", async () => {
    const { out, err } = await fuse("--method", "tiered", "--lists", '[["a","b"]]', "--tiers", '[{"ids":["b"]}]');
    expect(out).toBe("");
    expect(err).toMatch(/--tiers must be a JSON array/);
    expect(process.exitCode).toBe(1);
  });

  it("still fuses well-formed lists", async () => {
    const { out } = await fuse("--lists", '[["a","b"],["a","c"]]');
    expect(JSON.parse(out).fused[0].id).toBe("a");
  });
});
