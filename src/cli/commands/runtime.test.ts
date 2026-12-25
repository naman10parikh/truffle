import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Command } from "commander";
import { registerRuntimeCommands } from "./runtime.js";

const PRIOR_URL = process.env.MEILI_URL;
beforeEach(() => {
  process.env.MEILI_URL = "http://127.0.0.1:9"; // discard port, never a Meili
});
afterEach(() => {
  if (PRIOR_URL === undefined) delete process.env.MEILI_URL;
  else process.env.MEILI_URL = PRIOR_URL;
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

describe("truffle search --engine", () => {
  it("refuses an engine that is not wired instead of searching Meili", async () => {
    let err = "";
    vi.spyOn(process.stderr, "write").mockImplementation((s) => {
      err += String(s);
      return true;
    });
    const program = new Command();
    registerRuntimeCommands(program);
    await program.parseAsync(["node", "truffle", "search", "kubernetes", "--engine", "postgres"]);
    expect(err).toMatch(/engine "postgres" is not wired/);
    expect(process.exitCode).toBe(1);
  });
});
