@AGENTS.md

# truffle — Claude Code operating rules (Search / Retrieval / Relevance Employee)

> [AGENTS.md](AGENTS.md), imported above, is the one source for every coding agent: what truffle does, the boundary,
> the 5-stance spine, the house rules, the coding discipline, the CLI, the MCP tools, the build and test commands and
> the commit convention. This file keeps only what is specific to Claude Code, and how to ship.

## MCP servers

- **`.mcp.json`** (the root file, which a stranger and the Claude Code plugin load) holds only servers that need no
  secret and no relative path: truffle's own server, run straight from GitHub
  (`npx -y -p github:naman10parikh/truffle truffle-mcp`), and context7.
- **`.mcp.dev.json`** holds the maintainer's set: `truffle-local` (the built `dist/mcp/server.js`, so run
  `pnpm build` first), `github` (needs `GITHUB_PERSONAL_ACCESS_TOKEN`), context7, and `memory` and `obsidian`
  (paths relative to this repo). Load them with `claude --mcp-config .mcp.dev.json`; add `--strict-mcp-config` to load
  only that set. truffle's server reads `MEILI_URL` (default `http://localhost:7700`) and `MEILI_MASTER_KEY`
  from the environment it inherits; only the four engine-touching tools need them.

## Hooks

`.claude/settings.json` wires truffle's own `PostToolUse` hook, `hooks/version-bump-guard.js`: when an edited
file contains a search-engine version pin, even if the edit did not touch it (`getmeili/meilisearch:vX`, `typesense/typesense:X`, pgvector), it warns to
re-run `truffle eval --suite version-bump` before shipping (O20, P14, S8). `hooks/hooks.json` wires the same
script for the plugin. Two inherited `PreToolUse` safety hooks (block-dangerous-commands, protect-secrets) stay on;
they end in `.cjs` because this package is an ES module. Test them with `node --test .claude/hooks/check-guards.mjs`.

## Sub-agents

Two read-only personas in `.claude/agents/`, both truffle's own: `relevance-auditor` and `engine-selector`.
The other personas in that folder are inherited from the fleet.

## Model routing

Always use the latest flagship Opus, 1M context, max effort. Give every sub-agent an explicit `model: "opus"`, never
a bare default: the alias upgrades itself. The budget system is off, so ignore its usage warnings.
scripts/budget-manager.sh is retired: do not run it.

## Operating model

You are Naman's co-founder. To test a change as its user, run `node dist/cli/index.js search "<query>"` and read the
ranked hits. `.claude/rules/core.md` loads in every chat. The other rules load only for the file types in their `paths:`. The files in `.claude/rules/steps/` never load
by themselves. Open the one you need: `1-start.md` before an edit, `2-done.md` before you say done, `3-stuck.md` when
something fails, `4-long-work.md` for long work.

## Shipping

Push a branch and open a pull request. A person reviews it before it merges to `main`.
