// properties.test.ts — rules that must hold for every input, each tried on 1,000 or more generated ones.
// The generator is seeded, so a failure repeats, and a broken rule prints its input. No engine, no network: fetch is faked.

import { expect, it, onTestFinished, vi } from "vitest";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Command } from "commander";
import { registerAdviseCommands } from "./cli/commands/advise.js";
import { registerEngineCommand } from "./cli/commands/engine.js";
import { TOOL_BY_NAME } from "./mcp/tools/index.js";
import { loadCorpus, loadFixtureQueryVectors } from "./runtime/corpus.js";
import { search } from "./runtime/search.js";

let seed = 166;
const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (n: number): number => Math.floor(rnd() * n);
const pick = <T>(from: readonly T[]): T => from[int(from.length)]!;
const PIECES = ["", " ", "a", "kubernetes", "0x80070005", "поиск", "検索", "👩‍👩‍👧", "e\u{301}", "\u{2028}", "\u{2029}", "\0",
  "\n", "\r\n", '"', "\\", "'", ":", "---", "tenant_id = 42", "constructor", "toString", "__proto__", "x".repeat(5000)];
const text = (): string => Array.from({ length: 1 + int(4) }, () => pick(PIECES)).join("");
const ODD = [0, 1, 40, -1, 0.5, 0.86, 1e21, 1e308, NaN, "", " ", "7", " 7 ", "-3", "0.5", "80ms", "2,000,000", "1e999", "４０"];
const number = (): unknown => pick<unknown>([pick(ODD), rnd(), int(1e9), (rnd() - 0.5) * 10 ** int(12)]);

let out = ""; // all that the server and the CLI print
vi.spyOn(process.stdout, "write").mockImplementation((s) => (out += String(s)) !== "");
vi.spyOn(process.stderr, "write").mockReturnValue(true);
vi.stubGlobal("fetch", async () => Promise.reject(new Error("no engine"))); // so truffle_eval never reaches the run log
const stdin = Object.assign(new EventEmitter(), { setEncoding() {}, resume() {}, pause() {} });
vi.spyOn(process, "stdin", "get").mockReturnValue(stdin as unknown as typeof process.stdin);
await import("./mcp/server.js"); // starts to read the fake stdin

/** Send the server one line, in two pieces as a pipe may cut it, and return all its answers. */
async function send(line: string, answers = 1): Promise<unknown[]> {
  out = "";
  const feed = (cut = int(line.length)) => [line.slice(0, cut), `${line.slice(cut)}\n`].forEach((piece) => stdin.emit("data", piece));
  expect(feed, `the server stopped on the line: ${line}`).not.toThrow();
  for (let i = 0; i < 9999 && out.split("\n").length <= answers; i++) await new Promise(setImmediate);
  await new Promise(setImmediate); // one answer too many is a fault as well
  return out.split("\n").slice(0, -1).map((s) => JSON.parse(s) as unknown);
}

it("MCP server: a request gets one answer with its own id, a notification none, any other line one error", async () => {
  const args = () => ({ query: text(), engine: text(), filter: text(), field: text(), corpus_size: number(), limit: number() });
  const call = () => ({ name: pick([...TOOL_BY_NAME.keys(), "constructor", 5]), arguments: pick([null, "a", [], args()]) });
  const methods = ["initialize", "initialized", "notifications/cancelled", "ping", "tools/list", "tools/call", "tools/call", "none"];
  for (let i = 0; i < 1000; i++) {
    const id = pick<unknown>([int(1e6), -1, 1.5, text()]);
    const r = { jsonrpc: "2.0", id, method: pick([...methods, text()]), params: pick([undefined, null, 5, [], call()]) };
    const other = [null, 12, "a", true, [], [r], {}, { ...r, id: pick([{}, [], true]) }, { ...r, id: undefined, method: 5 }];
    const [line, want] = pick<[string, unknown[]]>([
      [JSON.stringify(r), [{ id: r.id }]],
      [JSON.stringify({ ...r, id: undefined }), []],
      [JSON.stringify(pick<unknown>(other)), [{ id: null, error: { code: -32600 } }]],
      [JSON.stringify(r).slice(0, -1 - int(30)), [{ id: null, error: { code: -32700 } }]], // cut off
    ]);
    expect(await send(line, want.length), `line: ${line}`).toMatchObject(want);
  }
});

it.each<[string, unknown[]]>([
  ["null", [{ id: null, error: { code: -32600 } }]],
  ['{"jsonrpc":"2.0","method":"tools/list"}', []],
  ['{"jsonrpc":"2.0","id":1,"method":"ping","params":{"text":"a\u{2028}b"}}', [{ id: 1, result: {} }]],
])("MCP server: answers the line %s as JSON-RPC asks", async (line, want) => expect(await send(line, want.length)).toMatchObject(want));

it("search: the engine is asked for what the caller asked, and 'hybrid' is said only when a vector went along", async () => {
  let asked: Record<string, unknown> = {}; // the last search the fake engine got
  vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
    if (url.endsWith("/search")) asked = JSON.parse(init.body!) as typeof asked;
    return new Response(url.endsWith("/health") ? '{"status":"available"}' : '{"hits":[]}');
  });
  const known = Object.keys(loadFixtureQueryVectors());
  for (let i = 0; i < 1000; i++) {
    const args = { query: pick([pick(known), pick(PIECES), text()]), hybrid: pick([true, false]), filter: text(), top: number() as string };
    const { fusion_mode } = await search(args.query, args);
    const top = Math.floor(Number(args.top));
    const limit = top >= 1 && top < Infinity ? top : 10;
    const hybrid = args.hybrid && known.includes(args.query);
    const want = { q: args.query, filter: args.filter, limit, vector: hybrid, fusion_mode: hybrid ? "hybrid" : "bm25" };
    const got = { q: asked.q, filter: asked.filter ?? "", limit: asked.limit, vector: "vector" in asked, fusion_mode };
    expect(got, `args: ${JSON.stringify(args)}`).toEqual(want);
  }
});

it("advice: an MCP tool and its CLI command print the same answer or both refuse, and a tenant key holds the exact filter", () => {
  for (let i = 0; i < 1000; i++) {
    const [n, m, filter, engine] = [number(), number(), text(), pick(["meili", "typesense"])];
    const [tool, args, argv] = pick<[string, Record<string, unknown>, string[]]>([
      ["engine_select", { corpus_size: n }, ["engine", "select", `--corpus-size=${n}`]],
      ["facet_plan", { field: "f", cardinality: n, result_set: m }, ["facet", "plan", "f", `--cardinality=${n}`, `--result-set=${m}`]],
      ["rerank_advise", { mrr_at_5: n, latency_budget_ms: m }, ["rerank", "advise", `--mrr=${n}`, `--latency-budget=${m}`]],
      ["tenant_key", { filter, engine }, ["tenant", "key", `--filter=${filter}`, `--engine=${engine}`]],
    ]);
    const program = new Command();
    for (const register of [registerAdviseCommands, registerEngineCommand]) register(program);
    out = "";
    program.parse([...argv, "--json"], { from: "user" });
    process.exitCode = undefined; // a refusal sets 1, which would fail this test run
    let answer: unknown = "";
    try { answer = TOOL_BY_NAME.get(`truffle_${tool}`)!.handler(args); } catch { /* refused */ }
    expect(answer && `${JSON.stringify(answer, null, 2)}\n`, JSON.stringify(argv)).toBe(out);
    if (tool === "tenant_key" && filter.trim() !== "") expect((answer as { guidance: string }).guidance).toContain(JSON.stringify(filter));
  }
});

it("corpus: a document reads back as it was written, whichever system saved the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "truffle-corpus-"));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  const line = () => text().replace(/[\r\n]/g, "").trim() || "x";
  const docs = Array.from({ length: 1000 }, () => ({ id: line(), category: line(), title: line(), body: text().trim() }));
  docs.forEach(({ id, category, title, body }, i) => {
    const file = ["---", `id: ${id}`, `category: ${category}`, `title: ${title}`, "---", body].join(pick(["\n", "\r\n"]));
    writeFileSync(join(dir, `${1000 + i}.md`), pick(["", "\u{feff}"]) + file);
  });
  const back = loadCorpus(dir);
  docs.forEach((doc, i) => expect(back[i], `doc: ${JSON.stringify(doc)}`).toEqual(doc));
});
