import { afterEach, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

let child: ChildProcess | undefined;
let root = "";

/** Run a copy of web/server.mjs in a temp repo, so the test never touches the real logs or CLI. */
async function startCockpit(): Promise<string> {
  root = mkdtempSync(join(tmpdir(), "truffle-cockpit-"));
  mkdirSync(join(root, "web"));
  writeFileSync(join(root, "web/server.mjs"), readFileSync(new URL("../../web/server.mjs", import.meta.url), "utf8"));
  const port = await new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
  const proc = spawn(process.execPath, [join(root, "web/server.mjs")], {
    env: { ...process.env, TRUFFLE_WEB_PORT: String(port) },
    stdio: ["ignore", "pipe", "ignore"],
  });
  child = proc;
  await new Promise<void>((resolve, reject) => {
    proc.stdout.once("data", () => resolve());
    proc.once("exit", () => reject(new Error("cockpit did not start")));
  });
  return `http://127.0.0.1:${port}`;
}

afterEach(() => {
  child?.kill("SIGKILL");
  rmSync(root, { recursive: true, force: true });
});

const badRequests: { name: string; path: string; init?: RequestInit }[] = [
  { name: "a path that is no URL", path: "//" },
  {
    name: "a NUL byte in an Ask query",
    path: "/api/ask",
    init: { method: "POST", body: JSON.stringify({ mode: "search", query: "a\u0000b" }) },
  },
  { name: "a null Ask body", path: "/api/ask", init: { method: "POST", body: "null" } },
];

it.each(badRequests)("fails only the one request on $name, and stays up", async ({ path, init }) => {
  const base = await startCockpit();
  expect((await fetch(`${base}${path}`, init)).status).toBe(500);
  expect((await fetch(`${base}/api/health`)).status).toBe(200);
});
