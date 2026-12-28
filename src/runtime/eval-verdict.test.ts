// eval-verdict.test.ts — `truffle eval` says PASS only when every golden check holds, tried on 1,000 generated engines.
// The generator is seeded, so a failure repeats, and a broken rule prints the answers. fetch and the run log are faked.

import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { loadGoldenExpectations } from "./corpus.js";
import { runEval } from "./eval-suite.js";

vi.mock("./run-log.js", () => ({ logRun: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

let seed = 166;
const int = (n: number): number => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
const pick = <T>(from: readonly T[]): T => from[int(from.length)]!;

it("passes if and only if every golden query, typo, product code and order holds", async () => {
  const { judgements, hybridOrderingProof: proof, lexicalIdRanking: lex } = loadGoldenExpectations();
  const typos = (JSON.parse(readFileSync("eval/golden/typo-set.json", "utf8")) as { cases: { typo: string; expectId: string }[] }).cases;
  const ALL = Array.from({ length: 12 }, (_, i) => `d${String(i + 1).padStart(2, "0")}`);
  const right = (q: string, hybrid: boolean): string[] => {
    if (q === proof.query) return hybrid ? [proof.hybridTopId, proof.bm25AloneTopId] : [proof.bm25AloneTopId, proof.hybridTopId];
    if (q === lex.query) return [lex.above, lex.below];
    return judgements.find((j) => j.query === q)?.relevant ?? [typos.find((t) => t.typo === q)!.expectId];
  };
  let answers = new Map<string, string[]>();
  let faults = 0; // how many answers this engine gets wrong, about
  vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
    if (!url.endsWith("/search")) return new Response('{"status":"available"}');
    const body = JSON.parse(init.body!) as { q: string; vector?: number[]; limit: number };
    const key = `${body.q}|${body.vector !== undefined}`;
    if (!answers.has(key)) {
      const good = right(body.q, body.vector !== undefined);
      const rest = ALL.filter((id) => !good.includes(id)).sort(() => int(3) - 1);
      const bad = [[], rest, [...rest.slice(0, int(9)), ...good], [...good].reverse(), good.slice(1), [good[0]!, ...rest]];
      answers.set(key, (int(16) < faults ? pick(bad) : [...good, ...rest.slice(0, int(9))]).slice(0, body.limit));
    }
    return new Response(JSON.stringify({ hits: answers.get(key)!.map((id) => ({ id })) }));
  });
  const verdicts = { true: 0, false: 0 };
  for (let i = 0; i < 1000; i++) {
    answers = new Map();
    faults = pick([0, 1, 1, 3]);
    const { pass } = await runEval({ suite: pick(["golden", "version-bump"]) });
    const got = (q: string, hybrid: boolean): string[] => answers.get(`${q}|${hybrid}`) ?? answers.get(`${q}|false`)!;
    const found = (q: string, hybrid: boolean, ids: string[]): number => ids.filter((id) => got(q, hybrid).includes(id)).length;
    const below = got(lex.query, true).indexOf(lex.below);
    const above = got(lex.query, true).indexOf(lex.above);
    const want =
      judgements.every((j) => found(j.query, true, j.relevant) > 0 && found(j.query, true, j.relevant) >= found(j.query, false, j.relevant)) &&
      typos.every((t) => got(t.typo, false).slice(0, 5).includes(t.expectId)) &&
      above !== -1 && (below === -1 || above < below) &&
      got(proof.query, false)[0] === proof.bm25AloneTopId && got(proof.query, true)[0] === proof.hybridTopId;
    expect(pass, JSON.stringify([...answers])).toBe(want);
    verdicts[`${want}`]++;
  }
  expect(Math.min(verdicts.true, verdicts.false)).toBeGreaterThan(100); // both answers were tried
});
