// `truffle route run` must fail when a step fails, with and without --json.
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RouteResult, StepRecord } from "../../dispatch/route.js";
import { registerRouteCommand } from "./route.js";

const state = vi.hoisted(() => ({ statuses: [] as string[] }));

vi.mock("../../dispatch/route.js", () => ({
  routeSearchJob: async (): Promise<RouteResult> => ({
    job: "route-test",
    steps: state.statuses.map((status, seq) => ({
      job: "route-test",
      seq,
      step: (["index", "search", "eval"] as const)[seq]!,
      ts: "2027-01-01T00:00:00.000Z",
      status: status as StepRecord["status"],
      detail: "made up for the test",
    })),
  }),
}));

async function run(...args: string[]): Promise<{ code: number; out: string }> {
  let out = "";
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  try {
    const program = new Command();
    registerRouteCommand(program);
    await program.parseAsync(["route", "run", ...args], { from: "user" });
  } finally {
    spy.mockRestore();
  }
  return { code: Number(process.exitCode ?? 0), out };
}

describe("truffle route run: the exit code", () => {
  let before: typeof process.exitCode;
  beforeEach(() => {
    before = process.exitCode;
    process.exitCode = undefined;
  });
  afterEach(() => {
    process.exitCode = before;
  });

  it.each([[[]], [["--json"]]])("is 1 when a step fails (%j)", async (args) => {
    state.statuses = ["ok", "error", "ok"];
    const { code, out } = await run(...args);
    expect(code).toBe(1);
    expect(out).toContain("error");
  });

  it.each([[[]], [["--json"]]])("is 0 when no step fails (%j)", async (args) => {
    state.statuses = ["ok", "engine-pending", "ok"];
    expect((await run(...args)).code).toBe(0);
  });
});
