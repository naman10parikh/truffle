// auto-switch-signal.test.ts: the loop restarts for its own degraded session, never for one in another project.

import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../scripts/auto-switch.sh", import.meta.url));

// Stands in for claude: a degraded signal is written during its first run, or it says SAYS. Later runs just finish.
const STUB = `#!/bin/bash
echo run >> "$CALLS"
echo "$CLAUDE_CODE_RETRY_WATCHDOG" > "$CALLS.waits"
if [ "$(wc -l < "$CALLS")" -eq 1 ]; then
  if [ "$FROM" = "other" ]; then
    echo "context-degraded" > "$SHARED_SIGNAL"
  elif [ "$FROM" = "own" ]; then
    echo "context-degraded" > "\${CLAUDE_SESSION_SIGNAL:-/dev/null}"
  fi
  echo "$SAYS"
fi
exit 0
`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "truffle-signal-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function sessionsStarted(from: "own" | "other" | "none", says = ""): number {
  const shared = join(dir, "tmp");
  const bin = join(dir, "bin");
  const calls = join(dir, "calls");
  const script = join(dir, "project", "scripts", "auto-switch.sh");
  for (const d of [shared, bin, join(dir, "project", "scripts")]) mkdirSync(d, { recursive: true });
  // Point the copy at a private /tmp, so the test never signals a real loop on this machine.
  writeFileSync(script, readFileSync(SCRIPT, "utf8").replaceAll('"/tmp/', `"${shared}/`));
  writeFileSync(join(bin, "claude"), STUB, { mode: 0o755 });
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\n", { mode: 0o755 }); // no real waiting

  const run = spawnSync("bash", [script], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      CALLS: calls,
      FROM: from,
      SAYS: says,
      SHARED_SIGNAL: join(shared, "claude-session-signal"),
    },
    timeout: 25000,
  });
  expect(run.status).toBe(0);
  return readFileSync(calls, "utf8").trim().split("\n").length;
}

describe("scripts/auto-switch.sh", () => {
  it("stops after a finished job when a session in another project degrades", () => {
    expect(sessionsStarted("other")).toBe(1);
  }, 30000);

  it("starts a fresh session when its own session degrades", () => {
    expect(sessionsStarted("own")).toBe(2);
  }, 30000);

  it("stops after a finished job that only wrote about a limit", () => {
    expect(sessionsStarted("none", "Added the rate limit to the API.")).toBe(1);
  }, 30000);

  it("tells a session to wait at a usage limit, so it keeps its place", () => {
    sessionsStarted("none");
    expect(readFileSync(join(dir, "calls.waits"), "utf8")).toBe("1\n");
  }, 30000);

  it("starts again after a session that hit its limit", () => {
    expect(sessionsStarted("none", "You've hit your session limit")).toBe(2);
  }, 30000);
});
