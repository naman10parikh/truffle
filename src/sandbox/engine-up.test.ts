// src/sandbox/engine-up.test.ts — `engine up` boots where MEILI_URL points, or refuses. Docker + fetch are faked.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const state = vi.hoisted(() => ({ calls: [] as string[][] }));

vi.mock("node:child_process", async () => {
  const { EventEmitter } = await import("node:events");
  const spawn = (_cmd: string, args: string[]) => {
    state.calls.push(args);
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    setImmediate(() => child.emit("close", 0));
    return child;
  };
  return { spawn, default: { spawn } };
});

import { engineUp } from "./engine-up.js";

describe("engineUp honours MEILI_URL", () => {
  beforeEach(() => {
    state.calls.length = 0;
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    // The engine answers only after `docker run`.
    vi.stubGlobal("fetch", async () => {
      if (!state.calls.some((a) => a[0] === "run")) throw new Error("connection refused");
      return new Response(JSON.stringify({ status: "available" }));
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("publishes the container on the port MEILI_URL names", async () => {
    vi.stubEnv("MEILI_URL", "http://localhost:7701");
    await engineUp("meili");
    expect(state.calls.find((a) => a[0] === "run")).toContain("7701:7700");
  });

  it("refuses a remote MEILI_URL before it removes or starts any container", async () => {
    vi.stubEnv("MEILI_URL", "http://search.example.com:7700");
    await expect(engineUp("meili")).rejects.toThrow(/not a local http address/);
    expect(state.calls.some((a) => a[0] === "rm" || a[0] === "run")).toBe(false);
  });
});
