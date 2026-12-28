import { afterEach, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

let child: ChildProcess | undefined;
let root = "";
const SLOW = 30_000; // each test starts two or three programs, which can pass 5 seconds on a busy machine

/** Run a copy of web/server.mjs in a temp repo, with a stand-in for the built CLI. */
async function startCockpit(files: Record<string, string>): Promise<string> {
  root = mkdtempSync(join(tmpdir(), "truffle-cockpit-"));
  const server = readFileSync(new URL("../../web/server.mjs", import.meta.url), "utf8");
  for (const [rel, text] of Object.entries({ "web/server.mjs": server, ...files })) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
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

it("reports a killed search as a failure, not as an empty success", async () => {
  // The same exit the 20s timeout causes, without the wait: ended by SIGKILL, with no output.
  const base = await startCockpit({ "dist/cli/index.js": 'process.kill(process.pid, "SIGKILL");' });
  const res = await fetch(`${base}/api/ask`, { method: "POST", body: JSON.stringify({ mode: "search", query: "x" }) });
  const r = (await res.json()) as { engineDown?: boolean; note?: string };
  expect(r.engineDown).toBe(true);
  expect(r.note).toContain("SIGKILL");
}, SLOW);

it("hands a typed corpus size to the CLI whole, so 2,000,000 is never read as 2", async () => {
  const base = await startCockpit({ "dist/cli/index.js": "process.stdout.write(JSON.stringify(process.argv.slice(2)));" });
  const ask = async (query: string): Promise<unknown> => {
    const res = await fetch(`${base}/api/ask`, { method: "POST", body: JSON.stringify({ mode: "engine", query }) });
    return ((await res.json()) as { result: unknown }).result;
  };
  expect(await ask("2,000,000")).toEqual(["engine", "select", "--json", "--corpus-size", "2,000,000"]);
  expect(await ask("a small shop")).toEqual(["engine", "select", "--json", "--corpus-size", "50000"]);
}, SLOW);
