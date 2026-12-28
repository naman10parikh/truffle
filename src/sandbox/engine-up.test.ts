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
    expect(state.calls.find((a) => a[0] === "run")).toContain("127.0.0.1:7701:7700");
  });

  it("starts an engine that only this machine can reach, whatever MEILI_URL says, or starts none", async () => {
    let seed = 166; // seeded, so a failure repeats
    const int = (n: number): number => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
    const pick = <T>(from: readonly T[]): T => from[int(from.length)]!;
    const LOCAL = ["localhost", "LOCALHOST", "127.0.0.1", "127.1", "0.0.0.0", "[::1]", "[0:0:0:0:0:0:0:1]"];
    const FAR = ["192.168.1.20", "10.0.0.5", "search.example.com", "localhost.example.com", "127.0.0.1.example.com", "[::]", "[fe80::1]", "mac.local"];
    vi.stubEnv("MEILI_MASTER_KEY", "");
    for (let i = 0; i < 1000; i++) {
      const local = int(2) === 0;
      const port = pick(["", ":80", `:${1 + int(65535)}`]);
      const url = `${pick(local ? ["http", "HTTP"] : ["http", "https"])}://${pick(["", "", "me:pw@"])}${pick(local ? LOCAL : FAR)}${port}${pick(["", "/", "/x?p=1:2"])}`;
      vi.stubEnv("MEILI_URL", url);
      state.calls.length = 0;
      await engineUp("meili").catch(() => undefined);
      const run = state.calls.find((a) => a[0] === "run");
      expect(run !== undefined, url).toBe(local);
      if (run) expect(run[run.indexOf("-p") + 1], url).toMatch(new RegExp(`^(127\\.0\\.0\\.1|\\[::1\\]):${port.slice(1) || "80"}:7700$`));
    }
  });

  it("refuses a remote MEILI_URL before it removes or starts any container", async () => {
    vi.stubEnv("MEILI_URL", "http://search.example.com:7700");
    await expect(engineUp("meili")).rejects.toThrow(/not a local http address/);
    expect(state.calls.some((a) => a[0] === "rm" || a[0] === "run")).toBe(false);
  });
});
