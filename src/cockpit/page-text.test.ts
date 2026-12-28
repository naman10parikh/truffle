// page-text.test.ts — text from a note, the run log, the CLI or a question is shown in the cockpit, never run.
// Loads web/app.js with a stand-in page and tries every rule on 1,000 or more generated texts.
// The generator is seeded, so a failure repeats, and a broken rule prints its text.

import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let seed = 166;
const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (n: number): number => Math.floor(rnd() * n);
const pick = <T>(from: readonly T[]): T => from[int(from.length)]!;
// every mark the reader knows, every quote, and three ways to run code, one of them without a quote or a bracket
const CODE = ["javascript:go", "x onclick=go ", "<img src=x onerror=go>"];
const PIECES = [..."[]()*`#<>\"'&/-| a\n", "&quot;", "https://x.test/", "---\n", ...CODE];
const WRAPS: ((a: string, b: string) => string)[] = [
  (a, b) => `[${a}](${b})`,
  (a, b) => `[[${a}|${b}]]`,
  (a) => `[[${a}]]`,
  (a) => `**${a}**`,
  (a) => "`" + a + "`",
  (a, b) => `\n| ${a} | ${b} |\n`,
];
const piece = (deep: number): string => (deep && int(2) ? pick(WRAPS)(text(deep - 1), text(deep - 1)) : pick(PIECES));
const text = (deep = 3): string => Array.from({ length: 1 + int(4) }, () => piece(deep)).join("");

// the stand-in page: it keeps all the HTML that the script writes, and each answer holds one text in every field
let written: string[] = [];
let timer = async (): Promise<void> => {};
const element = () => ({
  on: {} as Record<string, (e: unknown) => void>,
  addEventListener(type: string, fn: (e: unknown) => void) { this.on[type] = fn; },
  querySelectorAll: () => [],
  appendChild() {},
  classList: { toggle() {} },
  dataset: {},
  set innerHTML(html: string) { written.push(html); },
});
const elements = new Map<string, ReturnType<typeof element>>();
const find = (selector: string) => elements.get(selector) ?? elements.set(selector, element()).get(selector)!;
const verdict = (t: string) => ({ recall_at_10: t, mrr: t, engine: t, fusion: t });
const answers = (t: string): Record<string, unknown> => ({
  "/api/brain/list": { files: ["a.md"] },
  "/api/brain/doc": { error: t },
  "/api/brain/search": { hits: [{ file: t, line: t, score: 1, excerpt: t }] },
  "/api/runs": {
    runs: [
      { ...verdict(t), hit_rate: t, ts: t, step: t, duration_ms: t, model: t },
      { time: t, tool: t, status: t, duration: t },
    ],
  },
  "/api/evals": {
    acceptance: { status: t, note: t },
    versionBump: { status: "red", verdict: verdict(t) },
    tasks: [{ id: t, scenario: t, hamel: t, class: t, asserts: t, ciBlocking: true }],
    typoSet: [{ typo: t, correct: t }],
  },
});
const asked = (t: string) => [
  { error: t },
  { mode: "brain", hits: [{ file: t, line: t, score: 1, excerpt: t }] },
  { mode: "engine", raw: t },
  { mode: "engine", result: { engine: t, reason: t, honestCost: t, rightsizeVerdict: t, rejected: [t] } },
  { mode: "search", raw: t },
  { mode: "search", note: t },
  {
    mode: "search",
    result: {
      fusion_mode: t,
      relevance_note: t,
      hits: [{ id: t, title: t, category: t, score: 1 }],
      facets: { [t]: { [t]: t } },
    },
  },
];
let field = "x";
const page = vm.createContext({
  document: { querySelector: find, querySelectorAll: () => [], createElement: element },
  window: { scrollTo() {} },
  setTimeout: (fn: typeof timer) => { timer = fn; },
  clearTimeout() {},
  fetch: async (url: string) => ({ json: async () => answers(field)[url.split("?")[0]!] }),
}) as unknown as {
  esc(s: unknown): string;
  renderMarkdown(md: string): string;
  renderAsk(answer: unknown): string;
  loadBrainDoc(file: string): Promise<void>;
  loadRuns(): Promise<void>;
  loadEvals(): Promise<void>;
};
vm.runInContext(readFileSync(new URL("../../web/app.js", import.meta.url), "utf8"), page);
await new Promise(setImmediate); // the page loads its first note by itself

/** Draw every view with this text in every field; return all the HTML that was written. */
async function draw(t: string): Promise<string> {
  field = t;
  written = [];
  await page.loadBrainDoc(t);
  find("#brain-search-input").on.input!({ target: { value: `?${t}` } });
  await timer();
  await page.loadRuns();
  await page.loadEvals();
  return [...written, ...asked(t).map((answer) => page.renderAsk(answer))].join("\n");
}

const TAG = /<\/?[a-z][a-z0-9]*(?:\s+[a-z][a-z0-9-]*(?:="[^"]*")?)*\s*\/?>/gi;
/** The tags in this HTML with the names of their attributes. A mark that is left over could open one more. */
function tags(html: string, t: string): string {
  expect(html.replace(TAG, ""), `left over with ${JSON.stringify(t)}`).not.toMatch(/[<>"]/);
  return html.match(TAG)!.join("").replace(/="[^"]*"/g, "");
}

it("draws the same tags and attributes in every view, whatever the text says", async () => {
  const plain = tags(await draw("x"), "x");
  for (const part of ["<table class>", "<span class>", "<strong>", "<pre>"]) expect(plain).toContain(part);
  for (let i = 0; i < 1000; i++) {
    const t = `x${text()}`;
    expect(tags(await draw(t), t), JSON.stringify(t)).toBe(plain);
  }
});

it("reads a note into the reader's own tags only, with links to web addresses and to notes", () => {
  const OWN = new RegExp(
    [
      "</?(?:h[1-6]|p|ul|li|pre|code|strong|em|blockquote|table|tr|th|td)>|</(?:a|div|span)>|<hr/>",
      '<div class="frontmatter">',
      '<a class="wikilink" data-file="a\\.md">',
      '<span class="wikilink" style="border:none;cursor:default;color:var\\(--amber-soft\\)">',
      '<a class="wikilink" href="(?:https?://[^"]*|#)" target="_blank" rel="noopener">',
    ].join("|"),
    "g",
  );
  for (let i = 0; i < 5000; i++) {
    const note = text();
    // with the reader's own tags taken out, nothing may be left that opens one
    expect(page.renderMarkdown(note).replace(OWN, ""), JSON.stringify(note)).not.toContain("<");
  }
});

it("keeps the address and the label of a link as the note has them", () => {
  const html = page.renderMarkdown("see [Q&A <1>](https://x.test/?a=1&b=2) and [[no such note|R&D]]");
  expect(html).toContain('href="https://x.test/?a=1&amp;b=2"');
  expect(html).toContain(">Q&amp;A &lt;1&gt;</a>");
  expect(html).toContain(">R&amp;D</span>");
});

it("escapes a text so that it reads back as it was written", () => {
  const MARKS: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
  for (let i = 0; i < 1000; i++) {
    const t = text();
    expect(page.esc(t), JSON.stringify(t)).not.toMatch(/[<>"']/);
    expect(page.esc(t).replace(/&(?:amp|lt|gt|quot|#39);/g, (mark) => MARKS[mark]!)).toBe(t);
  }
});
