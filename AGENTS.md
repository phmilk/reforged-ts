# reforged-ts

## Overview

reforged-ts is a TypeScript API over the Natives of Warcraft III 3.0.1 and later, compiled to Lua with typescript-to-lua; a fork of [cipherxof/w3ts](https://github.com/cipherxof/w3ts). The workspace publishes eight packages: the library (Wrappers and Systems), the Typings, the Lua test harness, the lint plugin (the lint layer of the Guards), the map folder reader, the Built-in objects, the Creation CLI and the Studio. The Template (`phmilk/reforged-ts-template`) is the Reference consumer every library release must build. The Template's `AGENTS.md` is a Seed that becomes a Map project's own file; this file is not a Seed. `GLOSSARY.md` is the vocabulary: use its terms.

## Commands

Run each from the repository root; `package.json` holds what each one runs.

- `pnpm check`: before you report a task done (see "Definition of done").
- `pnpm build`: after changing a package another one consumes, before running that one's tests on their own.
- `pnpm test`: after a change, for every vitest project; `pnpm typings:check` runs the Typings drift check. One package's scripts and tests: the README's "Commands".
- `pnpm lint`: after an edit, for ESLint and the Prettier check; `pnpm format` fixes the formatting and fixable findings it reports.
- `pnpm typecheck`: while you edit, faster than a full check.
- `pnpm typings:generate`: after an Overlay edit or for a new Patch; the loop is in `packages/reforged-types/AGENTS.md`.
- `pnpm builtins:generate`: on a machine with the game, to extract the Built-in objects' index from its install and emit its artefacts (`packages/reforged-builtins/README.md`); `pnpm builtins:check`, run by `pnpm check`, emits them again from the committed index, without the game.
- `pnpm changeset add`: the changeset of a pull request. Run it without the prompt, as `docs/release.md` ("Adding a changeset") shows.

## Layout

- `packages/reforged-ts/`: the library, the Wrappers and Systems, and under `examples/` the compiled files every `@example` includes.
- `packages/reforged-types/`: the Typings, their generator and the Overlay. Read its `AGENTS.md` before changing the package.
- `packages/reforged-test/`: the Lua test harness the library's tests run on, and under `examples/` the compiled test files every `@example` of `reforged-test/map` includes.
- `packages/reforged-map/`: the reader of a Map project's map folder, run at build time: the declarations and the Lua stub of its Editor globals.
- `packages/reforged-builtins/`: the Built-in objects of each Patch (ADR 0013): the committed JSON index per Game version, its provenance and the unpublished generator that extracts them from an install.
- `packages/reforged-studio/`: the Studio (#829), published with the others and peer of `reforged-map`: its server (`startStudio`, the `reforged-studio` bin, a JSON API over a map folder), its page, and the reader of the game's install (CASC, SLK and profile readers, the game data model, path resolution) that the `reforged-builtins` generator imports.
- `packages/create-reforged-map/`: the Creation CLI (ADR 0018), which the Template gate runs on every release: `create`, which makes a Map project from the Template, and the command over it.
- `packages/eslint-plugin-reforged/`: the lint layer of the Guards. Read its `AGENTS.md` before adding or changing a rule, its fixtures, docs page or data files.
- `website/`: the pages of the docs site.
- `docs/adr/`: the decisions, numbered. `docs/research/`: the research they rely on (the probe map of the game's Lua).
- `docs/release.md`: changesets, versions and the release workflow.
- `docs/documentation.md`: the doc comment standard: tags, their order, the required-tag matrix, the style rules and the examples.
- `release/`: the release scripts, a private workspace package.
- `probe/`: the Probe runner, a private workspace package: Probes that run in the real game, `probe:build`, `probe:run` and `probe:read`. Read its `README.md` before writing a Probe or checking a fact in game.
- `test/`: the workspace-level tests: the tarballs, and under `conventions/` the checks on this file, the Agent skills and the editor settings.
- `.claude/skills/`: the Agent skills, listed under "Agent skills". `.claude/shared.json`: what both repositories share (ADR 0024).
- Diagrams: the README's "Map" indexes them. Read a flow's diagram before changing the flow: the packages, a pull request's CI, the release, an issue's life, the development loop, the Claim board, a Patch's adoption, a Probe run, the docs site, the Init stages.

## Rules

- Every public symbol carries TSDoc with the tags the [required-tag matrix](docs/documentation.md#required-tags-per-symbol-kind) sets for its kind, written to the style rules of `docs/documentation.md` (ADR 0004).
- Every member backed by a Native carries `@native` naming the Natives behind it.
- `*BJ` functions are never mirrored: what one offers is reimplemented over Natives (ADR 0008).
- A Wrapper covers every Native whose first parameter is its Handle type, or excludes it with a reason (ADR 0008).
- Work goes to `master`; a Spec or Ticket labelled `next` goes to `next` ([The `next` label](docs/agents/triage-labels.md#the-next-label)). Dist-tags, publishes and Template refs are the release workflow's alone, never set by hand: [Release channels](docs/release.md#release-channels).
- Every pull request carries a changeset, the empty one when nothing published changes (`docs/release.md`).
- Every `@example` is included with `{@includeCode}` from a compiled file: the library's under `packages/reforged-ts/examples/`, `harness/` or `game/`, and `reforged-test/map`'s under `packages/reforged-test/examples/` ([Examples](docs/documentation.md#examples), ADR 0004).
- Library code follows the README's "Rules for library code": read them before writing a Wrapper or a System.
- A fact only the game can settle (a value, a direction, an order, a crash) is checked by a Probe run you write and run with `probe:run`, end to end, in the same piece of work; its result goes where the fact is used (the issue's answer, `docs/research/`, a test's comment). It is never a Judgement call, and its issue carries the label `probe`, put before the Probe runs (`docs/agents/triage-labels.md`, "The `probe` label"). Screen checks and multiplayer go to a human, and an agent without the game stops: [`probe/README.md`](probe/README.md#what-stays-for-a-human).
- Before working on an issue, claim it: `gh issue edit <n> --add-assignee @me`, your first write, before the branch, the first commit, any comment and the pull request; a Ticket or an issue assigned to another login is theirs. A Ticket is claimed together with its Spec, and the stale rule and the takeover are in `docs/agents/issue-tracker.md`, "Claim".
- A Replaced skill (`to-spec`, replaced by `write-spec`; `to-tickets`, replaced by `split-spec`) is never run or recommended: run and name its Skill variant, and name the Replaced skill only beside its variant, on the same line (ADR 0027).
- Before running Subagents, read `docs/agents/development-loop.md`, "Subagents".
- Every implement ends with `/ship-branch`, which pushes the branch and opens its pull request: that is the Collaborator's request to push and open it, unless the Collaborator says otherwise in the session (ADR 0026).
- A Collaborator, or an Agent a Collaborator runs, merges their own pull request without a human review only by auto-merge (`gh pr merge --auto --squash`), after `/code-review` and the fixes of what it found: never with `--admin`, the API's merge endpoint or a required check red (ADR 0021).

## Runtime constraints

The game's Lua, as measured by the probe map (`docs/research/probe-map.lua`, results in #9):

- Lua is 5.3: `<const>`, `<close>` and `coroutine.close` are 5.4 and do not exist.
- Integers are 32-bit and wrap (`math.maxinteger + 1` is `-2147483648`): keep integer arithmetic inside that range.
- `debug`, `require`, `package`, `io`, `collectgarbage`, `dofile`, `loadfile`, `os.getenv` and `warn` do not exist: code and tests use the rest of the standard library.
- `load` works.
- `pairs` order is deterministic per game build but not guaranteed: iterate `SyncedMap` and `SyncedSet` wherever the order reaches game state.
- `config` runs before `main`. `InitGlobals`, `MarkGameStarted` and `InitBlizzard` exist before the map script and the rest is defined after it, so Native calls wait for an Init stage.
- Handle identity is stable across Natives: a Handle is a safe table key.
- Handle ids are not recycled immediately and are never data: key on the Handle, not on its id.
- The World Editor crashes on save when a pasted script contains a percent character: build one with `string.char(37)`.
- Async Natives (`GetLocalPlayer` and every Native the Typings mark `@async`) feed visuals only, never game state.

## Agent skills

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs under `docs/adr/`. See `docs/agents/domain.md`.

### Issue tracker

Issues live in this repo's GitHub Issues and are driven with the `gh` CLI. The wayfinder map for the first release is issue #1; its tickets are sub-issues with native "blocked by" dependencies. The Template's issues live in `phmilk/reforged-ts-template`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage labels are used as-is: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. Four kind labels sit next to them: `spec` on an issue created with `write-spec`, `ticket` on one created with `split-spec`, `probe` on one whose work includes a Probe run, `next` on a Spec or Ticket whose delivery needs a major. One state label, `needs-split`, is derived by the board on an open Spec with no Ticket. See `docs/agents/triage-labels.md`.

### Skills

One line per Agent skill of the repository: its `SKILL.md`, then its trigger. When your agent does not load skills, read the `SKILL.md` whose trigger matches the task and follow its steps.

- [add-lint-rule](.claude/skills/add-lint-rule/SKILL.md): guard a pitfall at lint level, or add a rule to `eslint-plugin-reforged`.
- [add-wrapper](.claude/skills/add-wrapper/SKILL.md): cover a Native, add a member to a Wrapper, or close a Native the Wrapper coverage report lists as missing.
- [new-patch](.claude/skills/new-patch/SKILL.md): adopt a new game Patch, from a jass-history tag or a "New Patch detected" issue.
- [next-step](.claude/skills/next-step/SKILL.md): print the next steps at the end of every `/grill-with-docs`, `/write-spec`, `/split-spec` and implement, or when explicitly asked for them.
- [ship-branch](.claude/skills/ship-branch/SKILL.md): push an implement's branch and open its pull request, at the end of every implement or when explicitly asked to ship a branch.
- [ship-issues](.claude/skills/ship-issues/SKILL.md): implement and ship the `ready-for-agent` issues outside a Spec, one after another, each with auto-merge, only when explicitly asked to.
- [ship-spec](.claude/skills/ship-spec/SKILL.md): run a split Spec from its Frontier to its close, each Ticket shipped with auto-merge, when explicitly asked to ship a Spec.
- [split-spec](.claude/skills/split-spec/SKILL.md): split a Spec into Tickets with its Coverage table, when explicitly asked to or when another skill asks for it. It replaces `to-tickets`.
- [write-spec](.claude/skills/write-spec/SKILL.md): write a Spec when explicitly asked for one, or when another skill asks for one. It replaces `to-spec`.

The other folders of `.claude/skills/` are the Upstream skills of [`mattpocock/skills`](https://github.com/mattpocock/skills), at the version [`skills-lock.json`](skills-lock.json) names.

## Definition of done

- `pnpm check` is green.
- A changeset is present: one naming each package whose published content changes, the empty one when nothing published changes (`docs/release.md`).
- Every new public symbol carries the TSDoc the [required-tag matrix](docs/documentation.md#required-tags-per-symbol-kind) sets for its kind, a compiled example included where it asks for one.
