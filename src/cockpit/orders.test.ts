// orders.test.ts — only the cockpit's own page and the programs of this Mac may use the server.
// Every mix of method, path, Host, Origin and Sec-Fetch-Site goes to the real web/server.mjs.

import { afterEach, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Agent, request, type IncomingMessage } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

let child: ChildProcess | undefined;
let root = "";
const agent = new Agent({ keepAlive: true });

/** Run a copy of web/server.mjs in a temp repo, so the test never touches the real logs or CLI. */
async function startCockpit(): Promise<number> {
  root = mkdtempSync(join(tmpdir(), "truffle-cockpit-"));
  mkdirSync(join(root, "web"));
  writeFileSync(join(root, "web/server.mjs"), readFileSync(new URL("../../web/server.mjs", import.meta.url), "utf8"));
  writeFileSync(join(root, "web/index.html"), "the page");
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
  return port;
}

afterEach(() => {
  agent.destroy();
  child?.kill("SIGKILL");
  rmSync(root, { recursive: true, force: true });
});

/** Send one request; fetch cannot set Host. */
function send(port: number, ask: string, headers: Record<string, string>): Promise<IncomingMessage> {
  const [method, path] = ask.split(" ");
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers, agent }, (res) => {
      res.resume().on("end", () => resolve(res));
    });
    req.on("error", reject).end();
  });
}

it("gives 403 to another name or another site, and serves every other request", { timeout: 60_000 }, async () => {
  const port = await startCockpit();
  const own = [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, "localhost"];
  const foreign = ["evil.example", `evil.example:${port}`, `localhost.evil.example:${port}`, "127.0.0.1.evil.example"];
  const asks = ["GET /", "HEAD /", "POST /", "GET /api/health", "DELETE /api/health", "POST /api/ask"];
  for (const Host of [...own, ...foreign]) {
    const ownOrigin = `http://${Host}`;
    for (const origin of ["", ownOrigin, `https://${Host}`, "http://localhost:1", "https://evil.example", "null"]) {
      for (const site of ["", "none", "same-origin", "same-site", "cross-site"]) {
        const headers = { Host, ...(origin && { Origin: origin }), ...(site && { "Sec-Fetch-Site": site }) };
        const ownPage = ["", ownOrigin].includes(origin) && ["", "none", "same-origin"].includes(site);
        for (const ask of asks) {
          const opensPage = ask === "GET /" || ask === "HEAD /"; // the page itself may be opened from a link anywhere
          const res = await send(port, ask, headers);
          const asked = `${ask} ${JSON.stringify(headers)} got ${res.statusCode}`;
          expect(res.statusCode !== 403, asked).toBe(own.includes(Host) && (ownPage || opensPage));
          expect(res.headers["access-control-allow-origin"], asked).toBeUndefined();
        }
      }
    }
  }
});
