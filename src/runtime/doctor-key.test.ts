// doctor-key.test.ts: the master key goes to the configured engine only, never to a caller-supplied engine_url.

import { describe, it, expect, afterEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { doctor } from "./doctor.js";

let server: Server | undefined;

afterEach(() => {
  vi.unstubAllEnvs();
  server?.close();
  server = undefined;
});

/** Start a stand-in engine that records the Authorization header of every request ("" when there is none). */
async function startEngine(seen: string[]): Promise<string> {
  server = createServer((req, res) => {
    seen.push(req.headers.authorization ?? "");
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ status: "available", pkgVersion: "1.28.0" }));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("doctor and the master key", () => {
  it("sends no Authorization header to a caller-supplied URL", async () => {
    const seen: string[] = [];
    const url = await startEngine(seen);
    vi.stubEnv("MEILI_URL", "http://127.0.0.1:9");
    vi.stubEnv("MEILI_MASTER_KEY", "dummy-key");
    const report = await doctor({ engineUrl: url });
    expect(report.reachable).toBe(true);
    expect(report.engine_version).toBe("1.28.0");
    expect(seen).toEqual(["", ""]); // GET /health, GET /version
  });

  it("still sends the key to the configured engine", async () => {
    const seen: string[] = [];
    const url = await startEngine(seen);
    vi.stubEnv("MEILI_URL", url);
    vi.stubEnv("MEILI_MASTER_KEY", "dummy-key");
    await doctor({});
    expect(seen).toEqual(["Bearer dummy-key", "Bearer dummy-key"]);
  });
});
