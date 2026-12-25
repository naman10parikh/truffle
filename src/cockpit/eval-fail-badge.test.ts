import { afterEach, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

let child: ChildProcess | undefined;
let root = "";

/** Run a copy of web/server.mjs in a temp repo, so the test controls its logs and never touches the real ones. */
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

it("does not show a failed class check as green", async () => {
  const base = await startCockpit({
    "eval/golden/golden-tasks.json": JSON.stringify({ tasks: [] }),
    "logs/runs.jsonl": JSON.stringify({
      kind: "eval",
      suite: "version-bump",
      recall_at_10: 1,
      mrr: 1,
      hit_rate: 1,
      regressions: 0,
      detail: "eval --suite version-bump: FAIL (4/5 class checks, 0 regressions)",
    }),
  });
  const r = (await (await fetch(`${base}/api/evals`)).json()) as { versionBump: { status: string } };
  expect(r.versionBump.status).toBe("regressed");
});
