// advise-numbers.test.ts — the advisory verbs refuse a number they cannot read instead of advising on it.

import { describe, it, expect, afterEach, vi } from "vitest";
import { Command } from "commander";
import { registerAdviseCommands } from "./advise.js";

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

async function run(...args: string[]): Promise<{ out: string; err: string; code: unknown }> {
  let out = "";
  let err = "";
  process.exitCode = undefined;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    err += String(chunk);
    return true;
  });
  const program = new Command();
  registerAdviseCommands(program);
  await program.parseAsync(["node", "truffle", ...args]);
  const code = process.exitCode;
  vi.restoreAllMocks();
  return { out, err, code };
}

describe("advisory verbs with unreadable numbers", () => {
  it.each([
    ["--cardinality", ["facet", "plan", "brand", "--cardinality", "2,000,000"]],
    ["--cardinality", ["facet", "plan", "brand", "--cardinality", "2M"]],
    ["--result-set", ["facet", "plan", "brand", "--cardinality", "5", "--result-set", "500k"]],
    ["--latency-budget", ["rerank", "advise", "--latency-budget", "50ms"]],
    ["--mrr", ["rerank", "advise", "--mrr", "90%"]],
    ["--mrr", ["rerank", "advise", "--mrr", "40"]],
  ])("%s is refused in %j", async (flag, args) => {
    const r = await run(...args);
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(r.err).toContain(flag);
  });

  it("still advises on plain numbers", async () => {
    const facet = await run("facet", "plan", "brand", "--cardinality", "2000000", "--json");
    expect(facet.code).toBeUndefined();
    expect((JSON.parse(facet.out) as { safe: boolean }).safe).toBe(false);
    const rerank = await run("rerank", "advise", "--mrr", "0.6", "--latency-budget", "50", "--json");
    expect((JSON.parse(rerank.out) as { decision: string }).decision).toBe("skip");
  });
});
