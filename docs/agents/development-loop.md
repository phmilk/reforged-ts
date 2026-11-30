# The development loop

The development loop takes a piece of work from an on-ramp to a merged pull request, one Agent skill per step. Every one of them comes with the clone, in `.claude/skills/`.

## Where the Agent skills come from

- **The Upstream skills.** Every skill of the loop but the repository's own is an Upstream skill: a skill of [`mattpocock/skills`](https://github.com/mattpocock/skills), committed unmodified in `.claude/skills/` at the version [`skills-lock.json`](../../skills-lock.json) names ([Installing and updating the Upstream skills](#installing-and-updating-the-upstream-skills)). A local session and a cloud session load the same files from the checkout; nothing is installed per machine, and upstream's plugin is not used (ADR 0022). A global copy left from before shadows them: [Removing the global copies](#removing-the-global-copies).
- **The repository's.** The project skills `add-wrapper`, `add-lint-rule` and `new-patch`, the Skill variants `write-spec`, `split-spec` and `next-step` ([Skill variants](#skill-variants)), `ship-branch`, which invokes `/code-review` and `/pr` by name, `ship-spec`, which invokes `/tdd`, `/code-review`, `/diagnosing-bugs` and `/ship-branch` by name, and `ship-issues`, which invokes the same four by name, live in `.claude/skills/` too, listed with their triggers under "Skills" in `AGENTS.md`.
- **One source for both repositories.** What both repositories run, the Upstream skills with their lock, the Skill variants that work issues on the Claim board (`write-spec`, `split-spec`, `next-step`), `ship-branch`, which opens an implement's pull request (ADR 0026), `ship-spec`, which runs a split Spec to its close, `ship-issues`, which runs the `ready-for-agent` issues outside a Spec one after another, the session-start hook, the background-wait check (`.claude/hooks/background-wait.mjs`, #767), the skill-target check (`.claude/hooks/skill-target.mjs`, #743), the map of Replaced skills (`.claude/hooks/replaced-skills.mjs`), the Replaced skill Stop check (`.claude/hooks/replaced-skill-stop.mjs`, #804) and the ship Stop check (`.claude/hooks/ship-stop.mjs`, #807), is written here, in the library, and the Template carries a copy of it (ADR 0024). [`.claude/shared.json`](../../.claude/shared.json) names what is shared. A change to a shared skill or file is made here, never in the Template's copy.
- **Set up for this repository.** The three agents docs, [`issue-tracker.md`](issue-tracker.md), [`triage-labels.md`](triage-labels.md) and [`domain.md`](domain.md), are the output of `/setup-matt-pocock-skills`, with the "Agent skills" block of [`AGENTS.md`](../../AGENTS.md#agent-skills) that points at them. The Upstream skills read them for this repository's tracker, labels and domain docs; the repository has since edited them (the Claim, the kind labels), so they are its own: change a convention there, never in a skill.
- **A name Claude Code leaves free.** A skill under a name Claude Code reserves for a built-in command is never loaded, which is why the skill that opens an implement's pull request is `ship-branch` ([ADR 0026](../adr/0026-an-implement-ends-with-its-pull-request-opened-by-ship.md), its amendment). The reserved names are listed in `test/conventions/skills.test.ts`, which refuses a folder of `.claude/skills/` under one of them.
- **Named in a diagram.** A diagram cites a folder of `.claude/skills/` by its slash command, an Upstream skill as well as one of the repository's own. A skill from anywhere else is declared, with its source, in the `external` list of `test/conventions/diagrams.test.ts`: add it there first.

## Installing and updating the Upstream skills

The Upstream skills are the skills of the `engineering` and `productivity` folders of [`mattpocock/skills`](https://github.com/mattpocock/skills), the set its plugin ships, copied into `.claude/skills/` for Claude Code at project scope (ADR 0022). [`skills-lock.json`](../../skills-lock.json) names each one with its source path and the hash of its folder. One command installs them and, run again, updates them to upstream's current files and rewrites the lock; run it from the repository root and commit the folders with the lock:

```sh
npx skills@1.7.4 add mattpocock/skills -a claude-code --copy -y -s ask-matt code-review codebase-design diagnosing-bugs domain-modeling grill-with-docs implement implement-spec improve-codebase-architecture pr prototype research retro setup-matt-pocock-skills tdd to-spec to-tickets triage wayfinder wizard grill-me grilling handoff teach to-questionnaire wait-what writing-for-agents
```

- **The skill names** are the `skills` of upstream's plugin manifest, [`.claude-plugin/plugin.json`](https://github.com/mattpocock/skills/blob/main/.claude-plugin/plugin.json): the folders of its `engineering` and `productivity` folders. A skill upstream adds there joins the list; one it moves to `in-progress`, `misc` or `deprecated` leaves it, and its folder and lock entry are removed with `npx skills@1.7.4 remove -y <name>`. The CLI skips a name that matches nothing without a word and still finds a name moved to `deprecated`, so the list is never trusted from memory: `pnpm skills:update` reads the manifest, removes what it no longer ships, installs the rest and rewrites the command above when the set changes. `release/test/skills-update.test.ts` holds the command above to the lock's names.
- **The line ends.** The CLI clones upstream with the machine's git configuration and hashes the files it copies. Git for Windows sets `core.autocrlf=true`, which turns upstream's LF into CRLF in the files and in the lock's hashes. On Windows, run the command in Git Bash with `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false` before it, so the files keep upstream's LF, as an install on Linux does.
- **Unmodified.** An Upstream skill is never edited by hand: git stores its files byte for byte, Prettier and ESLint skip them, and the skills conventions test (`test/conventions/skills.test.ts`) fails when a folder's files no longer give the hash the lock records. What the repository adds lives in its own Agent skills.
- **The variants.** An update that changes the Upstream skill a Skill variant was built from fails the same test until the variant is reviewed: [Skill variants](#skill-variants).
- **From the root scripts.** `pnpm skills:update` runs the same command for the manifest's names, with the line ends kept, then prints what moved in the lock (a folder's hash or its path in upstream) and the Skill variants left to review.

### The weekly update

Nobody needs to remember the update: [`skills-update.yml`](../../.github/workflows/skills-update.yml) runs it every Monday, in two steps, each a pull request under the repositories' GitHub App, so its CI runs. It never merges.

1. **The library.** It runs `pnpm skills:update` (on Linux, so the files keep upstream's LF), with no token: the skills CLI is code from npm, so the update leaves that job as a patch, and the job that holds the App's token commits it only once it has checked that the patch touches the lock, the Upstream skills' folders, this doc and its changeset, nothing else. Upstream moved when the update changes the lock; when it did not, nothing is opened. When it did, it opens a pull request from the branch `skills-update` with the update and an empty changeset: its diff is upstream's change, line by line, and its body lists the skills that moved and the Skill variants to review, which the skills conventions test turns red until each is reviewed. Push the review to that branch. A run while that pull request is open updates it instead of opening a second: when the branch already holds the same lock nothing is pushed, so the review stays; when upstream moved again, the branch is replaced from `master` and the body rewritten.
2. **The Template's copy.** It compares the Template's copy with what [`.claude/shared.json`](../../.claude/shared.json) names on `master` (`pnpm skills:copy`, which reads the Template's record of the copy, `.claude/shared.lock.json`). When the bytes differ, it replaces the copied files, deletes those no longer shared, rewrites the record's commit and hashes, and opens a pull request in the Template from its branch `sync/shared-skills`, replaced on every run that finds a difference. When they are the same, whatever commit the record names, nothing is opened. When a Template text outside the copy has to follow a shared change (its Seed `AGENTS.md` naming a renamed skill), push it as a commit to the `sync/shared-skills` pull request and merge that pull request before the next run: a run while it is open finds the difference again, replaces the branch and drops the commit. A library pull request from step 1 reaches the Template on the run after its merge.

Run it by hand, from `master` (its jobs that hold the App run in the environment `app`, which admits `master` and `next` alone), after merging a change to a shared skill or file:

```sh
gh workflow run skills-update.yml
```

`skills check` is not run: in `skills@1.7.4` it is another name of `skills update`, which reinstalls each skill as a symlink, without `--copy`, and for every agent it detects. The install above is the check.

### Skill variants

A Skill variant is an Agent skill of the repository built from an Upstream skill's steps, under its own name: `write-spec` is `to-spec`'s steps, `split-spec` is `to-tickets`' and `next-step` is `ask-matt`'s whole main flow in this repository's names, each of which an Agent may invoke. An Agent skill that only invokes Upstream skills by name, without copying their steps, is not a variant and records nothing.

- **Its own name.** A variant never takes an Upstream skill's name, so a slash command always means one skill.
- **Its source, in its frontmatter.** Under `metadata`, `upstream` names the Upstream skill and `upstream-hash` records the lock's version of it when the variant was built or last reviewed. The lock holds no commit or version number per skill: a skill's version there is the `computedHash` of its folder, which changes exactly when one of the folder's files does. `upstream-hash` is that hash, copied from `skills-lock.json`:

  ```yaml
  metadata:
    upstream: to-spec
    upstream-hash: <the computedHash of to-spec in skills-lock.json>
  ```

- **Reviewed on every update.** The skills conventions test fails when a variant records an Upstream skill the lock does not name, or a hash that is not the lock's current one. After an update moves that hash, read the diff of the Upstream skill's folder, carry the changed steps into the variant where they apply, then copy the new hash into `upstream-hash`.
- **What it replaces.** A variant may declare, under `metadata`, `replaces`: the Upstream skill it takes the place of, which is then a Replaced skill (ADR 0027). `write-spec` declares `replaces: to-spec` and `split-spec` declares `replaces: to-tickets`, since `to-spec` labels an unsplit Spec `ready-for-agent` against ADR 0025 and `to-tickets` writes no Coverage table. A Replaced skill keeps its folder unmodified (ADR 0022) but is never run or recommended: an Agent runs and names its variant, and names the Replaced skill only beside it, on the same line ("`write-spec` replaces `to-spec`"). The map lives in the variants' frontmatter alone, read by [`.claude/hooks/replaced-skills.mjs`](../../.claude/hooks/replaced-skills.mjs), a dependency-free reader the hooks import: the skill-target check stops a typed Replaced skill, and the Replaced skill Stop check sends back a reply that names one alone ([What the Replaced skill Stop check blocks](#what-the-replaced-skill-stop-check-blocks)); the skills conventions test fails when a `replaces` names no Upstream skill of the lock, and when `AGENTS.md` or this doc names a Replaced skill without its variant on the same line. A new variant that replaces an Upstream skill only declares it: nothing else is edited.
- **The human-only flag.** A variant may drop upstream's `disable-model-invocation: true`, so that an Agent or another skill can invoke it; its description then narrows the trigger to an explicit request or another skill's call, as `write-spec`'s does.

## Removing the global copies

In Claude Code a personal skill (`~/.claude/skills/<name>/`) wins over a project skill of the same name. A global copy of an Upstream skill, installed with the `skills` CLI before the skills came into the repository, therefore replaces the repository's without a word, and upstream's plugin `mattpocock-skills` loads every Upstream skill a second time under its own namespace (`mattpocock-skills:tdd`). Remove both once, naming the skills the warning below names:

```sh
npx skills remove -g <name>...
claude plugin uninstall mattpocock-skills@claude-plugins-official
```

A personal skill of your own that shares a repository skill's name is renamed or deleted by hand.

- **The warning.** The session-start hook [`.claude/hooks/shadowed-skills.mjs`](../../.claude/hooks/shadowed-skills.mjs), registered in the shared project settings [`.claude/settings.json`](../../.claude/settings.json), runs when a session starts or resumes. It names each personal skill that has the name of a folder of `.claude/skills/`, and the upstream plugin when `~/.claude/settings.json` enables it, with the command that removes them. Claude Code shows the warning in the session and gives it to the Agent too.
- **It never blocks.** The hook prints nothing when nothing shadows the repository's skills, always exits 0, and needs no `pnpm install`: it is dependency-free Node. Its test, `test/conventions/shadowed-skills.test.ts`, runs it against a fake home folder.

## The loop

An on-ramp shapes the work, the spec and its tickets fix it, the Claim takes it, an implementation skill carries it to its end, and `/ship-branch` opens the pull request; `/ship-spec` runs a split spec's tickets that way, one after another, to the spec's close, and `/ship-issues` runs the `ready-for-agent` issues outside a spec that way, one at a time:

```mermaid
flowchart TD
  %% diagram: development-loop
  %% covers: skills
  subgraph on_ramps["the on-ramps"]
    triage["/triage"]
    wayfinder["/wayfinder"]
    research["/research"]
    prototype["/prototype"]
    diagnosing_bugs["/diagnosing-bugs"]
  end
  grill_with_docs["/grill-with-docs"]
  write_spec["/write-spec: a spec"]
  split_spec["/split-spec: its tickets and its Coverage table"]
  claim["the Claim, the first write: gh issue edit --add-assignee @me"]
  implement["/implement, which does not claim"]
  implement_spec["/implement-spec, which does not claim"]
  tdd["/tdd"]
  code_review["/code-review"]
  next_step["/next-step"]
  ship_spec["/ship-spec: each takeable ticket claimed with the spec as it starts"]
  spec_closed["the spec closed on a green pnpm spec:check, with the end comment"]
  ship_issues["/ship-issues: each ready-for-agent issue outside a spec claimed as it starts, one at a time"]
  issues_report["the run's report in the chat, with a push"]
  ship["/ship-branch: the push, the pull request with its Review section, auto-merge unless a human is needed"]
  add_wrapper["/add-wrapper"]
  add_lint_rule["/add-lint-rule"]
  new_patch["/new-patch"]
  pull_request["a pull request with its changeset, pnpm check green"]
  merge["the merge into master"]

  wayfinder --> grill_with_docs
  research --> grill_with_docs
  prototype --> grill_with_docs
  diagnosing_bugs --> grill_with_docs
  triage -->|"a ready-for-agent issue"| claim
  diagnosing_bugs -->|"a bug fixed at once"| claim
  grill_with_docs --> write_spec
  write_spec --> split_spec
  split_spec --> claim
  split_spec -->|"a split spec, run to its close"| ship_spec
  claim -->|"a ticket or an issue"| implement
  claim -->|"the ready-for-agent issues outside a spec, one after another"| ship_issues
  claim -->|"every free ticket of a spec, with the spec"| implement_spec
  claim -->|"a Native to cover"| add_wrapper
  claim -->|"a pitfall to guard at lint level"| add_lint_rule
  claim -->|"a new Patch"| new_patch
  implement --> tdd
  implement_spec -->|"one implementer per ticket"| tdd
  ship_spec -->|"one implementer per ticket, in its own worktree from master"| tdd
  ship_issues -->|"one implementer per issue, in its own worktree"| tdd
  tdd --> code_review
  code_review -->|"its fixes, reviewed once more"| ship
  implement -->|"at its end"| ship
  implement_spec -->|"at its end, its draft marked ready"| ship
  ship_spec -->|"each implementer, at its end"| ship
  ship_issues -->|"each implementer, at its end"| ship
  ship -->|"a body from /pr"| pull_request
  add_wrapper --> pull_request
  add_lint_rule --> pull_request
  new_patch --> pull_request
  pull_request -->|"the required checks green, after /code-review"| merge
  merge -->|"the Frontier read again from master, until no ticket is open"| ship_spec
  ship_spec -->|"no ticket open"| spec_closed
  merge -->|"the next issue of its list claimed"| ship_issues
  ship_issues -->|"its list run, or a stop"| issues_report
  implement -->|"at its end"| next_step
  implement_spec -->|"at its end"| next_step
  next_step -->|"/code-review if not run, then /ship-branch"| ship
  next_step -->|"a cleared context, then the next Ticket of the Frontier"| claim
  next_step -->|"a cleared context, then the issues outside a spec listed takeable or waiting"| ship_issues
```

| Node               | Details in                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/triage`          | [its `SKILL.md`](../../.claude/skills/triage/SKILL.md); the labels it applies: [`triage-labels.md`](triage-labels.md)                                                                                                                |
| `/wayfinder`       | [its `SKILL.md`](../../.claude/skills/wayfinder/SKILL.md); its map and tickets: [Wayfinding operations](issue-tracker.md#wayfinding-operations)                                                                                      |
| `/research`        | [its `SKILL.md`](../../.claude/skills/research/SKILL.md)                                                                                                                                                                             |
| `/prototype`       | [its `SKILL.md`](../../.claude/skills/prototype/SKILL.md)                                                                                                                                                                            |
| `/diagnosing-bugs` | [its `SKILL.md`](../../.claude/skills/diagnosing-bugs/SKILL.md)                                                                                                                                                                      |
| `/grill-with-docs` | [its `SKILL.md`](../../.claude/skills/grill-with-docs/SKILL.md); the docs it reads and writes: [`domain.md`](domain.md)                                                                                                              |
| `/write-spec`      | [its `SKILL.md`](../../.claude/skills/write-spec/SKILL.md); [Skill variants](#skill-variants); its labels: [Kind labels](triage-labels.md#kind-labels); a map's end: [Wayfinding operations](issue-tracker.md#wayfinding-operations) |
| `/split-spec`      | [its `SKILL.md`](../../.claude/skills/split-spec/SKILL.md); [Skill variants](#skill-variants); its rule and table: [A Spec's coverage](issue-tracker.md#a-specs-coverage)                                                            |
| the Claim          | [Claim](issue-tracker.md#claim) in the issue tracker doc                                                                                                                                                                             |
| `/implement`       | [its `SKILL.md`](../../.claude/skills/implement/SKILL.md)                                                                                                                                                                            |
| `/implement-spec`  | [its `SKILL.md`](../../.claude/skills/implement-spec/SKILL.md)                                                                                                                                                                       |
| `/next-step`       | [its `SKILL.md`](../../.claude/skills/next-step/SKILL.md); [Skill variants](#skill-variants); added to the Agent's context by the skill-target check, under the table                                                                |
| `/ship-spec`       | [its `SKILL.md`](../../.claude/skills/ship-spec/SKILL.md); [ADR 0021](../adr/0021-an-agent-merges-its-own-pull-request-behind-the-required-checks-and-a-code-review.md); its implementers: [Subagents](#subagents)                   |
| the spec closed    | [Closing a Spec](issue-tracker.md#claim) in the issue tracker doc                                                                                                                                                                    |
| `/ship-issues`     | [its `SKILL.md`](../../.claude/skills/ship-issues/SKILL.md); its questions: [Asking the Collaborator](#asking-the-collaborator); its implementers: [Subagents](#subagents)                                                           |
| the run's report   | [The report](../../.claude/skills/ship-issues/SKILL.md#the-report) in its `SKILL.md`                                                                                                                                                 |
| `/tdd`             | [its `SKILL.md`](../../.claude/skills/tdd/SKILL.md)                                                                                                                                                                                  |
| `/ship-branch`     | [its `SKILL.md`](../../.claude/skills/ship-branch/SKILL.md); [ADR 0026](../adr/0026-an-implement-ends-with-its-pull-request-opened-by-ship.md)                                                                                       |
| `/code-review`     | [its `SKILL.md`](../../.claude/skills/code-review/SKILL.md); its reviewers and the fix round: [Subagents](#subagents)                                                                                                                |
| `/add-wrapper`     | [its `SKILL.md`](../../.claude/skills/add-wrapper/SKILL.md)                                                                                                                                                                          |
| `/add-lint-rule`   | [its `SKILL.md`](../../.claude/skills/add-lint-rule/SKILL.md); [Adding or changing a rule](../../packages/eslint-plugin-reforged/AGENTS.md#adding-or-changing-a-rule)                                                                |
| `/new-patch`       | [its `SKILL.md`](../../.claude/skills/new-patch/SKILL.md); [New Patch loop](../../packages/reforged-types/AGENTS.md#new-patch-loop)                                                                                                  |
| a pull request     | [Pull requests](../../CONTRIBUTING.md#pull-requests) and [Changesets](../../CONTRIBUTING.md#changesets) in the contributing guide                                                                                                    |
| the merge          | [Pull requests](../../CONTRIBUTING.md#pull-requests): the required checks                                                                                                                                                            |

- **The Claim is the first write**: `gh issue edit <n> --add-assignee @me` before the branch, the first commit, any comment and the pull request. `/implement` and `/implement-spec` do not claim by themselves: claim the ticket with its spec, the issue, or every free ticket of a spec with the spec, then invoke one. A spec is never claimed on its own, nor before its tickets; the on-ramps, triage and the split write without a Claim.
- **A project skill replaces `/implement`** for its task: `/add-wrapper` covers a Native, `/add-lint-rule` guards a pitfall at lint level, `/new-patch` adopts a Patch. Each carries its own steps to the pull request and its changeset.
- **`/implement` works one ticket or issue** on the current branch: `/tdd` at agreed seams, then `/code-review`. **`/implement-spec` works a whole spec** on one branch and one draft pull request closing its tickets, never the spec, which whoever merges closes after the coverage check ([Closing a Spec](issue-tracker.md#claim)): an implementer per ticket on the frontier of the task graph, each in its own worktree driving `/tdd`, a merger after each, then `/code-review` on the whole.
- **An implement ends with `/ship-branch`** ([ADR 0026](../adr/0026-an-implement-ends-with-its-pull-request-opened-by-ship.md)), the Collaborator's standing request to push and open the pull request unless they say otherwise in the session: its steps take the branch through a review, a green `pnpm check` and a body with a `## Review` section to a pull request with auto-merge on, unless a human is needed. A turn that ends an implement without its pull request is sent back once by the ship Stop check ([What the ship Stop check blocks](#what-the-ship-stop-check-blocks)).
- **`/ship-spec` runs a split Spec to its close** ([its `SKILL.md`](../../.claude/skills/ship-spec/SKILL.md), [ADR 0021](../adr/0021-an-agent-merges-its-own-pull-request-behind-the-required-checks-and-a-code-review.md)), when explicitly asked, after `/split-spec`: each Ticket of its Frontier, the Template's included, is claimed, implemented by a Subagent in its own worktree and shipped with `/ship-branch` and auto-merge, until it closes the Spec on a green `pnpm spec:check`, or a Ticket stops for a human; run again, it resumes from GitHub's state. `/implement-spec` stays for a Spec delivered in one pull request.
- **`/ship-issues` runs the `ready-for-agent` issues outside a Spec, one after another** ([its `SKILL.md`](../../.claude/skills/ship-issues/SKILL.md), [ADR 0021](../adr/0021-an-agent-merges-its-own-pull-request-behind-the-required-checks-and-a-code-review.md)), when explicitly asked, from a clone of the library: the issues of both Board repositories that `pnpm issues:takeable --json` lists for the login, or those `/ship-issues <n>...` names, each claimed as its work starts, implemented by a Subagent in its own worktree and shipped with `/ship-branch` and auto-merge, the next one claimed only after the previous pull request merged. With no numbers it confirms its list with one question first; it asks an Open decision an implementer meets and goes on with the answer ([Asking the Collaborator](#asking-the-collaborator)), and ends on a stop it cannot settle, its report in the chat with a push. Run again, it resumes what the login holds from GitHub's state. It takes no Ticket, no Spec and no blocked issue ([ADR 0025](../adr/0025-only-a-split-specs-unblocked-tickets-are-worked.md)): `/ship-spec` runs those.
- **A skill pointed at the wrong issue stops** ([ADR 0025](../adr/0025-only-a-split-specs-unblocked-tickets-are-worked.md)). The skill-target check, [`.claude/hooks/skill-target.mjs`](../../.claude/hooks/skill-target.mjs), runs on a typed `/implement`, `/implement-spec`, `/ship-spec`, `/ship-issues`, `/split-spec`, `/grill-with-docs` or `/write-spec` and on a call of the Skill tool with one of them, so a skill another skill invokes is held to the same rule and gets the same line. In a clone without the library's release package, `release/src/` (the Template's checkout among them), it stops `/ship-spec` and `/ship-issues` at once, typed or called through the Skill tool, before any read and so offline, naming the library's clone to run them from, where their commands live ([#1101](https://github.com/phmilk/reforged-ts/issues/1101)). For `/implement`, `/implement-spec`, `/ship-spec` and `/split-spec`, it reads the first issue of the arguments (`734`, `#734`, `owner/repo#734` or its URL) and stops the skill, saying what to run instead: `/implement` on an issue with an open blocker (the blockers, and the takeable Tickets of its Spec from `pnpm spec:frontier`; for an issue outside a Spec, `pnpm issues:takeable` in a clone of the library for the issues takeable now, and `/ship-issues` from that clone, the same sentence in the Template, since the check never imports the command); `/implement`, `/implement-spec` or `/ship-spec` on a Spec with no Ticket (`/split-spec <n>` first); `/split-spec` on a Spec with Tickets and a Coverage table (nothing to split); `/split-spec`, `/implement-spec` or `/ship-spec` on a closed Spec, and `/implement` on a closed Ticket (closed, and by whom). An issue named in full is named in full again, and so is any issue of another repository than the clone's, in the reason and in the command it gives. The Upstream skills cannot carry the rule in their steps (ADR 0022), and the claim check stops a merge, not the work before it. When it lets a skill through, it adds a line to the Agent's context. For `/implement` and `/implement-spec`, the line names, when the session is on the default branch, the branch `<type>/<n>-<slug>` to create from the remote default first, then says to end the work with `/ship-branch` (ADR 0026) and `next-step`; off the default branch it names `/ship-branch` and `next-step` only. The current and default branches (`git branch --show-current`, and `origin/HEAD`) reach that line as facts read with `git`; when `git` cannot read them, the line names the branch to create as a condition. For `/grill-with-docs`, `/write-spec` and `/split-spec`, the line is the `next-step` one alone; `/ship-spec` and `/ship-issues` get none, and `/ship-issues`, which takes its issues from `pnpm issues:takeable`, reads no issue. `next-step` prints at most five numbered next steps of the main flow from the real state of the work, its issue, its Spec and its pull request: `/write-spec` after a grilling, `/split-spec` after a Spec, the Claim and `/implement` after a split, `/ship-branch` after an implement, and after a lone `/implement` of an issue outside a Spec, `/ship-issues` when `pnpm issues:takeable --json` lists a takeable or waiting issue. `/ship-spec` and `/ship-issues` end on their own report, without it. `/grill-with-docs` and `/write-spec` name no issue to check, so the check reads nothing from GitHub for them. A typed Replaced skill, or a call of the Skill tool with one, is stopped before anything else, naming the variant to run with the same arguments (ADR 0027). That stop reads the map of Replaced skills from the skills' folders, so it needs neither GitHub nor an issue reference. With no issue reference it reads no issue and lets the skill run with its line; when `gh` or the network fails it lets the skill run with a one-line warning, its line still added, since the claim check holds the rule on the pull request.

## Asking the Collaborator

A decision that is the Collaborator's, an Open decision met mid-work among them, is put to them as a question when the session can ask, in one shape whichever skill asks it ([#1094](https://github.com/phmilk/reforged-ts/issues/1094)). The Collaborator may follow the session from a phone through Remote Control.

- **Who asks.** Only the main conversation asks, with `AskUserQuestion`. A Subagent never does: it stops and reports the decision with its options, and the main conversation asks ([#1093](https://github.com/phmilk/reforged-ts/issues/1093)).
- **The header.** A question's `header` is the issue's reference, at most 12 characters: `#<n>` for an issue of the library (`#1041`), `tpl#<n>` for an issue of the Template (`tpl#131`). A question about no single issue, a skill's confirmation of the list it will run, takes the skill's name instead, as its header and in its push.
- **The text.** It stands alone on a phone: the issue's title and number, the decision, and one line of why.
- **The options.** They come from the report that met the decision. The recommended one comes first, its label ending in "(Recommended)", and each option's description says its consequence. A question has 2 to 4 options, and a call asks 1 to 4 questions, more in later calls; a question that depends on another's answer goes in a later call.
- **The language.** The question and its options are in the conversation's language. What is written back is in English, the answer translated.
- **"Other".** Free text that settles the decision is the answer. Free text that opens new ground continues the same Subagent by its id with that text, and its next questions are a new round.
- **The push.** Right before each question, a `PushNotification` with the issue's title and "waiting for your answer", so a question never waits unseen. The Collaborator's prerequisite is the "Push when actions required" setting, on.
- **The answer, written back.** Each answer is written back under "Decided by the Collaborator", in the pull request's body (`/ship-branch` adds the section): the question, its answer and the date. Answered, the Open decision is decided and holds nothing ([`GLOSSARY.md`](../../GLOSSARY.md), Open decision).
- **Judgement calls.** A Judgement call is never asked: the Agent makes it and lists it in the pull request's body.

## Subagents

An Agent that runs Subagents (`/implement-spec`, `/ship-spec`, `/ship-issues`, `/code-review`, any skill that hands a task to another Agent) follows these rules beside the Upstream skills, which stay unmodified (ADR 0022). Where a step of theirs says otherwise, the rule here wins.

- **Worktrees, made by hand.** Make each implementer's worktree yourself, from the integration branch, check its base before the Subagent starts, and give the Subagent its absolute path:

  ```sh
  git worktree add --no-track .claude/worktrees/<name> -b <branch> <integration-branch>
  git -C .claude/worktrees/<name> merge-base --is-ancestor <integration-branch> HEAD
  ```

  The Agent tool's worktree isolation stays unused: it refuses as unverifiable many commands this repository runs (a `cd` through a variable, the `GIT_CONFIG_COUNT=` prefix of the skills install, `gh --jq` with a newline). The Subagent's prompt says its worktree is already on the right base, and that a wrong base is reported, not repaired: the Subagent stops and says so, and never resets, though step 4 of `/implement-spec` tells it to reset onto the integration branch. Each worktree runs its own `pnpm install`: its `node_modules` is never linked to another checkout's. Once a branch is merged, remove its worktree as [Removing a worktree](#removing-a-worktree) says.

- **Commands, in the foreground.** A Subagent runs every command in the foreground, with a timeout of at most ten minutes (`timeout: 600000`); a longer check is split into steps that each fit, `pnpm check` into `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test` and the rest of its script. The tool call passes `timeout`, and the harness moves the command to the background sooner all the same: after 180 s with `timeout: 600000`, after 120 s without one ([When the harness moves a foreground command to the background](#when-the-harness-moves-a-foreground-command-to-the-background)). So a command that may run past 180 s is one the Subagent expects to be moved: the command goes on there, and the Subagent keeps its turn and reads the output file the tool result names, with short foreground commands that each end within 120 s, until the file shows the command's exit. It never ends its turn on that wait. Only a completion notice wakes an Agent that waits on a background command, and it sometimes never comes: the process dies, or the waiter went idle first. The main conversation keeps background commands for real parallelism (a CI watch), each with a bounded runtime (a `timeout`, a runner's own limit), and stops what it started once it no longer needs it. An Agent ends a turn on a background wait only with something that wakes it, a Monitor or a scheduled wakeup that checks the condition; with neither, its reply says what is pending and how the Collaborator can check it. Subagents themselves may run in parallel: each is listed as in flight while it runs, and its completion notice is its report.
- **Spawn Subagents unnamed.** An unnamed Subagent hands back one report. A named agent is a teammate: each of its messages and idle notices arrives in the Collaborator's conversation as a turn of its own. A name is for an agent the Collaborator wants to talk to back and forth. An unnamed Subagent is still continued by its id, to hand it the review's findings.
- **The prompt.** A Subagent's prompt carries pointers (the issue, the Spec, the worktree's path, the commits) and these rules: commands in the foreground, no turn ended on a background wait, one report when done, and an Open decision reported with its options, never asked ([Asking the Collaborator](#asking-the-collaborator)). Before writing it, read each criterion of the Ticket for a GitHub write: an issue comment, an `Outcome:` line, a line of the pull request's body. Permit each such write in the prompt, or make it yourself from the report.
- **Real state.** Before telling the Collaborator that something runs or progresses, the orchestrating Agent checks the list of agents (`ListAgents`), the processes, and the worktree's files and commits. A Subagent's own "still running" is a claim to check, never relayed as fact. When an idle notice says a Subagent waits on a background command, check at once; when nothing runs, send the Subagent a message that resumes the work.
- **Integration, checked before it moves.** The integration branch moves while implementers work, so the tip an implementer merged may be an old one, though its report says the tip. Before fast-forwarding the integration branch onto an implementer's branch, run `git merge-base --is-ancestor <integration-branch> <branch>`; when it fails, merge the current tip into that branch yourself and run again the checks the merge touches. `master` moves too: before `gh pr ready`, merge `origin/master` into the integration branch, run again the checks the merge touches, push, and confirm `gh pr view --json mergeStateStatus` is not `DIRTY`.
- **Review, by fresh Subagents.** `/code-review` runs its reviewers as fresh Subagents, as clean as a new session. Their prompt carries pointers only: the diff command, the standards, the issue and the Spec. The implementer's report, outcomes and justifications stay out of it, so its conclusions cannot steer the review.
- **Fixes, and one more round.** The implementer fixes what the review found, so the fix starts from the context that wrote the code. Then one more `/code-review` runs on the fix commits alone, by fresh Subagents: its fixed point is the last commit before the fixes. What it finds is fixed, and what stays a judgement call goes to the pull request's body. There is no third round. This round is what makes ADR 0021's "the pull request has been through `/code-review`, and what it found is fixed" verifiable.

### Removing a worktree

Every removal of a worktree that holds work or an install (commits, edited files, a `node_modules`), a Subagent's or any other, follows this recipe, from its repository's checkout, in Git Bash on Windows:

1. `git worktree remove <path>`. When it succeeds, the removal is done.
2. When it fails, read `git worktree list`, whatever the error said:
   - **It no longer names `<path>`:** the remove unregistered the worktree and failed to delete its folder. Delete the folder with `rm -rf <path>`.
   - **It still names `<path>`,** a dirty worktree among the causes: leave the folder and its branch as they are, since uncommitted work may be in it, and report the path and the error.

A throwaway worktree that holds neither work nor an install, like the detached one `ship-spec` reads the Changesets status in, is removed with `git worktree remove --force`.

The folder left behind has one measured cause (2026-11-25, on Windows, with `core.longpaths` set, [#941](https://github.com/phmilk/reforged-ts/issues/941)): pnpm links the packages of `node_modules` with junctions, and `git worktree remove` follows them. A junction to a sibling under `node_modules/.pnpm/` makes it fail with `Directory not empty`, after it unregistered the worktree. Git Bash's `rm -rf` does not follow a junction, so it deletes the folder and nothing else.

**Never run `git worktree remove` on a worktree whose `node_modules` holds a junction to outside it,** one linked to the main checkout's among them: git follows that junction too, exits 0 and deletes the contents of its target, outside the worktree. That is why a worktree's `node_modules` is never linked to another checkout's. Delete such a worktree's folder with `rm -rf <path>`, then drop its registration with `git worktree prune`: measured on 2026-11-26, on Windows with git 2.53.0, on a worktree holding a junction to a folder outside it, the two left `git worktree list` without the worktree and the folder outside with its file.

`core.longpaths` (`git config --global core.longpaths true`) does not prevent the folder left behind. On Windows it guards against one other failure only, `Filename too long` on the deep paths of `node_modules`.

### When the harness moves a foreground command to the background

Measured on 2026-11-26 with Claude Code 2.1.332, in one interactive session on Windows, for [#942](https://github.com/phmilk/reforged-ts/issues/942): the same Bash tool call, `sleep 200` in the foreground (no `run_in_background`), made once per row.

| Caller            | `timeout` on the tool call | Result                                                                                                                   |
| ----------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Main conversation | none                       | Moved to the background after 120 s: "Command did not complete within its 120s timeout and was moved to the background". |
| Main conversation | `600000`                   | Finished in the foreground after 200 s, exit 0.                                                                          |
| Unnamed Subagent  | none                       | Moved to the background after 120 s, with the same words as the main conversation's.                                     |
| Unnamed Subagent  | `600000`                   | Moved to the background after 180 s: "Command was moved to the background […] after running for 180s".                   |

What the four runs show:

- **No run was killed.** Each moved command went on in the background and ended at 200 s with exit 0. Its tool result named a task id and an output file, which held the command's output and, at its end, its exit code. Its completion notice arrived, in the three cases, while the caller was still working: the runs do not show whether one reaches a caller that ended its turn.
- **Without `timeout`, the limit is 120 s,** for both callers: the tool's default timeout moves the command, it does not kill it.
- **With `timeout: 600000`, the caller decides.** The main conversation's command stayed in the foreground for its 200 s; the Subagent's was moved after 180 s. The runs tell apart the caller and the `timeout` parameter and nothing else: one run per row, one command, one session.

So `timeout: 600000` does not keep a Subagent's command in the foreground past 180 s, and a wait made of tries under 120 s each, like the 100 s tries of `ship-spec`'s check lock, stays in the foreground with or without it. Measure again when a version of Claude Code changes these figures.

### What the background-wait check blocks

The background-wait check is one script, [`.claude/hooks/background-wait.mjs`](../../.claude/hooks/background-wait.mjs), on two hooks of the shared settings, `PreToolUse` and `Stop`. It blocks two things, wherever hooks run, `claude -p` and cloud sessions included:

- **A Subagent's background command.** A Bash or PowerShell call with `run_in_background` from a Subagent is denied, with the reason: run it in the foreground with a timeout of at most ten minutes, or split it, and when the harness moves it to the background all the same ([When the harness moves a foreground command to the background](#when-the-harness-moves-a-foreground-command-to-the-background)), keep the turn and read its output file. The main conversation's pass.
- **An empty wait.** A turn whose last reply says it waits on background work, while the Stop lists no background task and no session cron, is blocked once: the Agent is told to verify, then resume the work or say plainly that nothing runs. A wait the reply only quotes does not count, so a retrospective or the report of a stall passes: a code span or block, curly quotes, guillemets, or straight quotes that open and close at a word's edge. A `>` line counts, since an Agent writes its own status in one. The stop after that passes, so a false alarm costs one verification and never a loop.

What it sees of an idle teammate, from [#768's `Outcome:`](https://github.com/phmilk/reforged-ts/issues/768#issuecomment-6441630181): in an interactive session a named agent left idle after its report is listed among the Stop's background tasks as a running teammate, so a wait on it passes, though it sends nothing more until it gets a message. In `claude -p` a named agent is no teammate: it ends `completed`, is absent from the background tasks, and a reply that waits on it is blocked once. Unnamed Subagents are seen alike in both.

### What the Replaced skill Stop check blocks

The Replaced skill Stop check is one script, [`.claude/hooks/replaced-skill-stop.mjs`](../../.claude/hooks/replaced-skill-stop.mjs), on the `Stop` hook of the shared settings beside the background-wait check (ADR 0027). It reads the map of Replaced skills from the skills' folders, through [`.claude/hooks/replaced-skills.mjs`](../../.claude/hooks/replaced-skills.mjs), and the last reply of the turn, line by line:

- **A Replaced skill named alone.** A line that names a Replaced skill without its variant, as a command, a word or inside a code span, blocks the turn once: the Agent is told which variant to name instead (`write-spec` for `to-spec`, `split-spec` for `to-tickets`) and rewrites those lines.
- **What passes.** A line that names both, as in "`write-spec` replaces `to-spec` here", passes; a variant on another line does not pair with it. The stop after a block passes too, since its stop hook is already active, so a false alarm costs one rewrite and never a loop.

### What the ship Stop check blocks

The ship Stop check is one script, [`.claude/hooks/ship-stop.mjs`](../../.claude/hooks/ship-stop.mjs), on the `Stop` hook of the shared settings beside the background-wait and Replaced skill Stop checks (ADR 0026). It catches a forgotten `/ship-branch` from three facts, each read only when the ones before it call for it:

- **An implement after the last `/ship-branch`.** The transcript's lines, read in order: a typed `/implement` or `/implement-spec`, or a call of the Skill tool with one, that no `/ship-branch` follows. A command a tool's result or a reply only quotes, and a Subagent's line, do not count. `/ship-spec` and `/ship-issues` are no implements: each issue's implementer ends with `/ship-branch` in its own worktree, while the main conversation stays on the default branch.
- **Commits ahead.** The branch's commits ahead of the remote default, `git rev-list --count origin/<default>..HEAD`, the default read from `origin/HEAD`.
- **The pull request.** The branch's pull request, `gh pr list --head <branch> --state all --json state,isDraft,autoMergeRequest,headRefOid`, read with the branch's last commit (`git rev-parse HEAD`): a draft, open with auto-merge, or open without it; with none open, merged, when one was merged with that commit as its head; else none.

With an implement pending, commits ahead, and no pull request or a draft (which cannot carry auto-merge), it blocks the turn once: the Agent is told to run `/ship-branch`, or to say in its reply why the work stops there. An open pull request passes, with auto-merge or without it, since `/ship-branch` leaves auto-merge off when a human is needed. A merged one passes too: a squash leaves the branch's commits ahead of the remote default though the work is shipped, and commits made after the merge are not its head, so they still block (#971). The stop after a block passes, since its stop hook is already active, so a false alarm costs one look and never a loop; and so does any stop when the transcript, `git` or `gh` cannot be read, so a network failure never traps a session. A stop with work in flight passes too, before any read: one whose `background_tasks` lists a running Subagent or background command, or whose `session_crons` lists a wakeup the session scheduled, as during the `/code-review` that `/ship-branch` waits on (#953). The work has not ended there, and the stop after it finishes meets the check again. The check passes every stop for as long as either list holds an entry: a wakeup in `session_crons`, or, in an interactive session, a named agent left idle, which `background_tasks` lists as a running teammate until it is stopped ([What the background-wait check blocks](#what-the-background-wait-check-blocks)). That is one more reason to spawn Subagents unnamed.
