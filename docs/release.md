# Releasing

How the eight packages of this repository (`reforged-ts`, `reforged-types`, `reforged-test`, `eslint-plugin-reforged`, `reforged-map`, `reforged-builtins`, `create-reforged-map` and `reforged-studio`) are versioned and published, for contributors, AI agents and the maintainer. The decision is [ADR 0009](adr/0009-independent-semver-with-changesets-and-patch-field.md); the build is [#46](https://github.com/phmilk/reforged-ts/issues/46).

[Changesets](https://github.com/changesets/changesets) drives the versions. Each pull request carries a changeset that names the packages it changes and their bumps; the version step turns the pending changesets into versions and changelogs.

## Contributing a change

### Adding a changeset

Add one changeset per pull request. Its text is the changelog entry, so write it for the Map project author reading the changelog: what changed and what to do about it.

Interactively:

```sh
pnpm changeset
```

Without the prompt, which is how an AI agent adds one (flags take comma-separated package names; the file gets a generated name):

```sh
pnpm changeset add --minor reforged-types -m "Declare the Natives of the new Patch."
pnpm changeset add --major reforged-ts --patch reforged-test -m "Remove the deprecated constructors."
pnpm changeset add --empty
```

By hand, a Markdown file in `.changeset/` with any name (kebab-case, describing the change), other than `README.md`. The frontmatter maps each package to `major`, `minor` or `patch`; the body is the summary, Markdown allowed:

```md
---
"reforged-ts": minor
"reforged-test": minor
---

`Timer.every(interval, handler)` starts a periodic Timer and returns it.
```

**The empty changeset.** A change that publishes nothing (the website, CI, the release scripts, a test or a comment) carries an empty changeset: `pnpm changeset add --empty`, or the same file with nothing between the two `---` lines. It releases nothing and says that no release was forgotten.

`release:check-changeset` accepts an empty changeset for every package the pull request changed, publishable ones included: the empty changeset is the author's statement that nothing publishable changed (a comment or a test inside a package folder), and the script cannot tell such a change from one that ships. Review is the check: a pull request that changes what a package ships and carries only an empty changeset is sent back for a real one.

`release:check-changeset` also fails a major changeset of a package at its first stable version or after on a pull request based on `master`: that major goes to the branch `next` ([Release channels](#release-channels), "The major refusal").

The changelog generator ([`@changesets/changelog-github`](https://github.com/changesets/changesets/tree/main/packages/changelog-github)) prefixes each entry with a link to the pull request that added the changeset, its commit and its author.

### The `reforged.patch` field

Every publishable package declares the game Patch it supports in its `package.json`, as a full Build:

```json
"reforged": { "patch": "3.0.0.24268" }
```

It is the minimum Patch the package supports ([ADR 0009](adr/0009-independent-semver-with-changesets-and-patch-field.md)), and the one place that says so: the compatibility matrix and the docs read it, and so will the Patch-watch workflow the workflows spec plans ([#48](https://github.com/phmilk/reforged-ts/issues/48)). Private packages (the workspace root, the release scripts) have none. The fields must agree:

- Each names a Patch `reforged-types` ships an entry for: a Game version folder of the Typings (`packages/reforged-types/3.0.1/`) whose `manifest.json` records that Build.
- The library's (`reforged-ts`) is the newest Patch the Typings ship an entry for: the library pins the newest Patch it supports.

`pnpm release:check-patches` checks both and prints one line per package that breaks them. It is the script CI calls ([#48](https://github.com/phmilk/reforged-ts/issues/48)), and the compatibility matrix generator runs the same check before writing a row. Its programmatic entry point is `checkPatches` in `release/src/check-patches.ts`.

### Choosing the bump for a Patch

A new game Patch is adopted in one pull request: the Typings are regenerated for it (the New Patch loop of `packages/reforged-types/AGENTS.md`), and **`reforged.patch` moves with the changeset that adopts the Patch, in the same pull request**. The changeset gives each package its bump by these rules:

- **A Patch that adds Natives:** a minor for `reforged-types` (new declarations); a minor for `reforged-ts` when new Wrappers ship; a minor for `reforged-test` when stubs are added; no bump for `eslint-plugin-reforged` unless one of its data files changes.
- **A Patch that changes or removes a Native the public API depends on:** a major for `reforged-ts` only if its public API breaks, otherwise a minor with a changelog note naming the Native. A major needs its migration page and `renames.json` entries.
- **A generator fix in the Typings:** a patch release of `reforged-types`.
- **The Built-in objects:** `reforged-builtins` takes the verdict of the record `pnpm builtins:generate` prints for the Patch (loop step 5): a minor for added objects or changed Game data sets, a major for a removed object, a renamed constant or an object whose kind changed. A major needs its migration page and the package's rename entries, which the generator writes ([The major-changeset gate](#the-major-changeset-gate)).

Which fields move:

- `reforged-types` and `reforged-ts` move to the new Patch every time, since the library pins the newest Patch the Typings ship.
- `reforged-builtins` moves to the new Patch every time it is regenerated for it: `builtins:generate` writes its `reforged.patch`, and its `exports` move to a Game version the Build opens.
- Another package moves when the minimum Patch it supports changes, or when the Typings drop the Game version its Build belongs to: `reforged-types` ships only the Game versions from its own `reforged.patch` up (#800), so a field naming an older Build moves to that `reforged.patch`.
- When the new Build shares its Game version with the old one (`3.0.0.24268` then `3.0.0.24277`), the Game version folder is regenerated from the new Build and the old Build loses its entry: every field naming the old Build moves to the new one.

When the rules give the library no bump, its field still moves, so the changeset names it with `none` (which `release:check-changeset` accepts for the changed manifest); no library version is released and its next release carries the field:

```md
---
"reforged-types": minor
"reforged-ts": none
---

Declare the Natives of Patch 3.0.0.24277.
```

## Changesets configuration

`.changeset/config.json`:

| Setting                      | Value                                                | Why                                                                                                  |
| ---------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `fixed`, `linked`            | empty                                                | Independent versioning: each package moves only with its own changesets (ADR 0009).                  |
| `baseBranch`                 | `master`                                             | The branch releases are cut from.                                                                    |
| `access`                     | `public`                                             | Unscoped public packages.                                                                            |
| `commit`                     | `false`                                              | The release workflow commits the versions, in the Version Packages pull request.                     |
| `changelog`                  | `@changesets/changelog-github`, `phmilk/reforged-ts` | Entries link the pull request and its author.                                                        |
| `updateInternalDependencies` | `patch`                                              | A released package's ranges on its workspace dependencies follow any bump of them, patches included. |
| `privatePackages`            | `{ "version": false, "tag": false }`                 | The workspace root and `reforged-ts-release` (the release scripts) are never versioned or tagged.    |
| `ignore`                     | `reforged-ts-website`                                | See [the website](#the-website).                                                                     |
| `format`                     | `auto`                                               | Changelogs and manifests are formatted by the Prettier the workspace uses.                           |

**No peer-bump majors.** A package whose peer dependency is bumped does not get a major. In Changesets 3 a dependent gets a patch, and only when the new version leaves its range: a minor on `reforged-types` moves `reforged-types` alone, and a major on it gives `reforged-ts` and `eslint-plugin-reforged` a patch ("Updated dependencies"). No setting is needed for this; `release/test/versioning.test.ts` proves it on a scratch copy of the workspace.

### The website

The docs site is the workspace package `reforged-ts-website`, in `website/` ([#40](https://github.com/phmilk/reforged-ts/issues/40)). It is `private` and its name is in `ignore`, so it is never versioned, tagged or published even if `privatePackages` changes, and `pnpm changeset status` never lists it. It depends on the library, the Typings, the lint plugin and the release package (for the rename map module) through `workspace:^` links; the reverse must never happen: Changesets rejects a package that depends on an ignored one. A change to the site alone carries [an empty changeset](#adding-a-changeset).

### Versioning locally: the GitHub token

The changelog generator asks GitHub for the pull request and author of each changeset, so `changeset version` needs a GitHub token and fails without one: the one `gh auth token` prints works, as does a personal token with the `read:user` and `repo:status` scopes. CI passes its own. Locally, with the changesets committed:

```sh
# Git Bash or Linux
GITHUB_TOKEN="$(gh auth token)" pnpm changeset version
```

```powershell
# PowerShell
$env:GITHUB_TOKEN = gh auth token; pnpm changeset version; Remove-Item Env:GITHUB_TOKEN
```

Or put `GITHUB_TOKEN=<token>` in a `.env` file at the repository root, which git ignores and the generator reads.

## Release channels

What a release publishes and what it is checked against follow the branch it runs from, for every package and for the Template ([ADR 0031](adr/0031-a-releases-channel-follows-the-branch-it-runs-from.md)). One module of the release package, `release/src/release-channel.ts`, holds the rule: it takes the branch and the versions of the workspace's packages, and answers the channel.

| Branch   | Dist-tag | Template ref          | A major changeset                                                                             |
| -------- | -------- | --------------------- | --------------------------------------------------------------------------------------------- |
| `master` | `latest` | the Template's `main` | only for a package not yet at its first stable version (a prerelease of `1.0.0`, or below it) |
| `next`   | `next`   | the Template's `next` | for every package                                                                             |

Any other branch has no channel: a release runs from `master` or `next`, and the release scripts refuse any other branch, naming both. `release:dist-tag` reads the channel's dist-tag. [The Template dispatch](#the-template-dispatch) reads the channel's Template ref, which names the branch the Template's sync goes to; the Template gate, the Template clone and the packed Creation CLI read it too, as [the Template gate](#the-template-gate) describes.

**The major refusal.** `release:check-changeset` reads the channel of a pull request's base branch, named by CI as `origin/<branch>`, and fails a changeset the pull request adds that bumps by a major a package the channel refuses it for: on `master`, a package at its first stable version or after. Its message names the package, the changeset, the branch `next` and this section. On `next` it takes a major of every package. During the build phase it refuses none on `master` either, since every package is a prerelease of its first stable. A base that is neither `master` nor `next` has no channel, and the check refuses no major there.

- **`master` is the stable channel.** A Map project installs from it without a dist-tag: `npx create-reforged-map my-map`, `pnpm add reforged-ts`, `pnpm update`. During the build phase every package is a prerelease of its first stable, so `master` publishes the alphas on `latest` and takes a major of any package.
- **`next` is the channel of a major in preparation**, the Next branch: cut from `master` in Changesets pre mode (`beta`, then `rc`) when a major is prepared, with a branch `next` on the Template too, and merged into `master` by a human when the major ships, after which both branches `next` are deleted. A Map project tries a beta with `npx create-reforged-map@next` or `pnpm add reforged-ts@next`. Until a major is in preparation there is no branch `next`, and nothing moves the `next` dist-tag: the first release from the Next branch does ([#1062](https://github.com/phmilk/reforged-ts/issues/1062), Out of Scope).
- **No canary, no `v<major>` line.** There are no snapshot releases and no maintenance branches: the [support window](#support-window) stands.

[The release workflow](#the-release-workflow) runs on pushes to both branches, one and the same workflow: a beta is released as a stable is. The environment `app`, the home of the App's key, admits `master` and `next` alone ([Repository variables and secrets](#repository-variables-and-secrets)); the [repository-setup wizard](#the-repository-setup-wizard) writes that policy. The npm trusted publisher names the workflow file and no branch, so it does not change.

### Starting a major

When a major is to be prepared, after 1.0.0 (`master` is then out of pre mode), a maintainer starts the Next branch. The push that creates `next` starts a release run from it, so everything that run reads is in place first, in this order:

1. Set the repository settings that [Keeping `next` up to date](#keeping-next-up-to-date) lists, and wait until the last release run of `master` has finished, with no version waiting to be published.
2. Cut the Template's `next` from its `main`: `gh api -X POST repos/phmilk/reforged-ts-template/git/refs -f ref=refs/heads/next -f sha=$(gh api repos/phmilk/reforged-ts-template/git/ref/heads/main --jq .object.sha)`. The Template gate of a release from `next` clones it, the packed Creation CLI downloads it and the Template dispatch syncs it, so it exists before the first release from `next`.
3. Cut `next` from `master` and enter pre mode with the `beta` identifier in its first commit, then push it: `git switch -c next origin/master`, `pnpm changeset pre enter beta` (it writes `.changeset/pre.json`), `pnpm changeset add --empty`, a commit of both, and `git push -u origin next`, the push that creates the branch. Each release from `next` then publishes prereleases on the `next` dist-tag, such as `2.0.0-beta.0`, and later release candidates (`rc`).

Then the Specs and Tickets of the major carry the label `next`, their worktrees start from `origin/next` and their pull requests go to `next` ([The `next` label](agents/triage-labels.md#the-next-label)). Without the label, work goes to `master`.

### Keeping `next` up to date

While a major is prepared, `.github/workflows/next-sync.yml` (`next-sync`) keeps the Next branch from drifting from the fixes on `master`. It runs on each push to `master`, one run at a time (concurrency group `next-sync`, never cancelled), in two jobs:

| Job      | Runs                                | Holds                                                                                          | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detect` | always                              | `contents: read`, no secret                                                                    | Looks for a branch `next` with `git ls-remote`. While there is none, it says so in a notice and `merge` is skipped: nothing is opened, and no run asks the environment `app` for the key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `merge`  | when `detect` found a branch `next` | `contents: read`, the App (contents, pull requests and issues write), in the environment `app` | Mints the App's token with the key passed by name, then runs git and `gh` alone, no code of the checkout. Updates the branch `master-into-next`: without an open pull request it starts again at the push's commit; with one, `master` is merged into it (a fast-forward unless it holds an Agent's resolution, which is kept), pushed with a lease so a resolution pushed meanwhile is never overwritten. Then it opens the pull request "master into next" from that branch into `next` if none is open, and turns on its auto-merge by a merge commit (`gh pr merge --auto --merge`) when the branch merges cleanly into `next`. When `next` already holds the commit, it does nothing. When the merge conflicts (the branch into `next`, or `master` into a branch holding a resolution), it opens one issue "Merge conflict: master into next" labelled `ready-for-agent`, naming the conflicting files and the commands that resolve them, or comments on the open one, unless its last word already says the same. |

The pull request merges by a merge commit, never a squash: `next` then holds `master`'s commits, so each sync merges only what came after them, and the conflicts a squash would raise again at every sync never come back. An Agent that takes the issue merges `origin/master` and then `origin/next` into `master-into-next`, resolves the conflicts, pushes, turns on the pull request's auto-merge with `gh pr merge <pr> --auto --merge` and closes the issue once the pull request merged. `release/test/next-sync.test.ts` holds the workflow's shape and runs its git steps on fixture repositories; `release/test/github-app.test.ts` holds its job to the environment `app`.

Before a branch `next` is cut, the repository needs what the workflow uses and today's settings leave out: merge commits allowed (the [repository-setup wizard](#the-repository-setup-wizard) keeps squash merge alone, and the ruleset of `master` keeps `master` to squash), and a ruleset on `next` requiring CI's checks, which run on every pull request, for the auto-merge to wait on: without required checks, GitHub refuses to turn on the auto-merge of a pull request it can merge at once.

### Closing a Ticket delivered on `next`

GitHub reads a pull request's closing keywords (`Closes #<n>`) only when it merges into the default branch: a pull request into `next` links no issue, and its merge closes none. So a Ticket of a major, delivered on `next`, is closed by `.github/workflows/next-close.yml` (`next-close`), and the Spec's coverage check (`pnpm spec:check`, which reads each Ticket's state and close reason) and the board read it as one delivered on `master`. It runs on each push to `next`, in two jobs:

| Job     | Runs                        | Holds                                                              | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | --------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find`  | always                      | `contents`, `pull-requests` and `issues` read, no secret           | Runs `node release/src/next-close.ts` with no install: finds the pull request into `next` whose merge commit is the pushed commit, reads the closing keywords of its body as GitHub documents them (`release/src/closing-keywords.ts`), and outputs the open issues of this repository it names. A push that merged no pull request, or a body that names no open issue, outputs none. An issue of another repository is named in the job summary, to close by hand. |
| `close` | when `find` output an issue | `contents: read`, the App (issues write), in the environment `app` | Mints the App's token with the key passed by name, then runs `gh` alone, no code of the checkout: closes each issue as completed, with a comment that links the pull request. One it cannot close fails the job after the others are closed.                                                                                                                                                                                                                         |

The claim check reads the same keywords: on a pull request into `next`, where GitHub's `closingIssuesReferences` is empty, it reads the issues its body names and claims them as on `master` ([`docs/agents/issue-tracker.md`, "Claim"](agents/issue-tracker.md#claim)). `release/test/next-close.test.ts` holds the workflow's shape and runs its close step; `release/test/next-close-cli.test.ts` runs the script on a stub of the API; `release/test/github-app.test.ts` holds the `close` job to the environment `app`.

The readers of an issue's Closing pull requests follow the Next branch too, as [ADR 0031](adr/0031-a-releases-channel-follows-the-branch-it-runs-from.md) has the release follow it: the Claim board, `pnpm spec:frontier` and `pnpm closing-pull-requests` read them through one module, `release/src/closing-pull-requests.ts`. Into `master` (the Template's `main`) it answers GitHub's link; into `next`, the open pull requests into `next` whose body's closing keywords name the issue, read by `closing-keywords.ts` as `next-close` reads them, and for the command the merged ones too, from GitHub's issue search. Only the issue's own repository counts, as for `next-close`: a keyword naming an issue of the other Board repository names none of these. So a Ticket whose Closing pull request into `next` is ready for review reads In review on the board, a draft keeps it In progress, and `spec:frontier` lists it in the Ticket's `pullRequests`, the JSON shape unchanged. A repository with no branch `next` reads as before. Each reader keeps its token and its rights ([What each token may write](#what-each-token-may-write)): the board's reconcile reads with `PROJECT_TOKEN`; its labels job, whose Issue status mirrors the same Status, reads with the App's token it already mints; `spec:frontier` and the command read with the caller's `gh` token; and none of them writes what it reads here. The claim check is unchanged and keeps its own copy of the reading, `readOpenClosingPullRequests` ([#1082](https://github.com/phmilk/reforged-ts/issues/1082)). `release/test/closing-pull-requests.test.ts` runs the module on a stub of the API, and the board's and `spec:frontier`'s tests read a Ticket's pull request into `next` through it.

### Shipping a major

The merge of `next` into `master` is a human step: a major ships only when someone decided it is ready, and no workflow or Agent merges it. An issue labelled `ready-for-human`, "Ship `<major>`.0.0", carries its checklist, the [1.0.0 checklist](#leaving-pre-mode-the-100-checklist) generalised:

- [ ] No major changeset is pending on `next`: the last Version Packages pull request of `next` merged after the last major changeset, so each one is consumed into `.changeset/pre/`. A major changeset still in `.changeset/` would be one the pull request into `master` adds, and [the major refusal](#release-channels) fails it there.
- [ ] Pre mode is exited on `next`: `pnpm changeset pre exit`, merged into `next` by a pull request. From then on, every Version Packages pull request a release run of `next` opens, after any push to `next` (the items below, a `next-sync` merge), is closed unmerged: the stable major is versioned and published from `master`, on `latest`, never on `next`, and [`release:dist-tag`](#the-dist-tag) refuses a stable version on `next` all the same.
- [ ] The migration page and the rename entries of each pair the major opens are on `next`: `reforged-ts@<n>` to `reforged-ts@<n+1>` in `packages/reforged-ts/migration/renames.json`, and the pair of every other package it bumps by a major, such as `reforged-builtins` ([The major-changeset gate](#the-major-changeset-gate)).
- [ ] The Template's `next` is merged into its `main` first, by a pull request of the Template, so the Template's `main` is ready for the major when `master` releases it.
- [ ] The Template gate is green on `next`: the last release run from `next`, or its [dry run](#the-dry-run) (`gh workflow run release.yml --ref next -f dry-run=true`).

Then a human merges `next` into `master` by a pull request from `next`, right after the Template's merge and with nothing else merged into `master` in between: a release from `master` in that window would gate the packages of the old major against a Template `main` already on the new one. The next release from `master` publishes the major on `latest`. Last, both branches `next` are deleted, this repository's and the Template's (`git push origin --delete next`, and `gh api -X DELETE repos/phmilk/reforged-ts-template/git/refs/heads/next`): until the next major there is no Next branch, and [`next-sync`](#keeping-next-up-to-date) does nothing.

## Pre mode and the `next` dist-tag

The workspace is in Changesets pre mode with the `alpha` identifier during the build phase: `.changeset/pre.json` holds `{ "mode": "pre", "tag": "alpha" }`, entered with `pnpm changeset pre enter alpha` and committed. Every version is `1.0.0-alpha.N`, and each package counts its own `N`, moving only with its own changesets. `changeset version` moves the changesets it consumed into `.changeset/pre/`, where they wait to be rolled into the 1.0.0 changelog when pre mode exits. The Version Packages pull request carries `(alpha)` in its title.

The alphas go to npm under the `latest` dist-tag, the dist-tag of `master` ([Release channels](#release-channels)), so a Map project installs the current alpha with `pnpm add reforged-ts`, and `npx create-reforged-map` runs the current Creation CLI. The pre state does not decide the dist-tag, the branch does: the prereleases of a major, in pre mode on the Next branch, go under `next`. Changesets refuses `changeset publish --tag` in pre mode and when publishing from packed tarballs, and writes the pre identifier (`alpha`) as the tag of a prerelease, so the tag is not a command-line option: the release workflow writes the channel's dist-tag into the `tag` of each entry of the publish plan (`publish-plan.json`) before publishing ([`release:dist-tag`](#the-dist-tag)).

## The first alpha

### Starting versions

The first `changeset version` in pre mode must give each of the first four packages exactly `1.0.0-alpha.0`; `reforged-map`, `reforged-builtins`, `create-reforged-map` and `reforged-studio` came later ([Packages that come later](#packages-that-come-later)). Changesets computes a prerelease as the bump of the current version plus `-alpha.N`, so the starting point matters: a package at `1.0.0` with a major changeset would get `2.0.0-alpha.0`, and one at `0.0.0` with only minors would get `0.1.0-alpha.0`.

The mechanism chosen: every publishable package is at `0.0.0`, and `.changeset/first-release.md` majors all four. A major on `0.0.0` is `1.0.0`, so each package gets `1.0.0-alpha.0` whatever else is pending; the first-release entry opens each package's changelog and rolls into its 1.0.0 changelog. `pnpm changeset status` shows the plan, and `release/test/versioning.test.ts` proves the outcome with the real configuration.

A package at `0.0.0` is never packed or published: its versions are applied first.

### Applying the versions

The first versions are applied on `master` before [the first-publish wizard](#the-first-publish-wizard) runs, which publishes what `master` holds:

1. On a branch from `master`, with a token for the changelog generator (see [Versioning locally](#versioning-locally-the-github-token)), run `pnpm changeset version`.
2. Check the result: all four manifests at `1.0.0-alpha.0`, a `CHANGELOG.md` per package, the consumed changesets moved to `.changeset/pre/`, `.changeset/pre.json` unchanged. Run `pnpm install` and `pnpm check`.
3. Open a pull request with the result and merge it.

When the release workflow is already on `master`, its Version Packages pull request carries the same result and can be merged instead. The run that merge starts goes on to pack, gate and publish, and its publish job stops at [the publish check](#the-publish-check), naming the four packages as not on npm yet: expected, since trusted publishing cannot create a package. Run the wizard next; it publishes what `master` holds, so that failed job needs no re-run.

### The first-publish wizard

`release/first-publish.sh` walks the maintainer through [human steps](#human-steps) 1 to 4 in one sitting. Run it from the repository root, in Git Bash on Windows or a shell on Linux, on a clean `master` with [the versions applied](#applying-the-versions):

```sh
bash release/first-publish.sh --dry-run  # review: prints every command, publishes nothing
bash release/first-publish.sh
```

Its stages, in order:

1. **Checks:** git, node, pnpm and npm on the PATH; the checkout on `master`, clean and at `origin/master`; `.changeset/pre.json` in pre mode `alpha`; the four manifests at `1.0.0-alpha.0` (it stops here, pointing at [Applying the versions](#applying-the-versions), when they are not); and what npm holds for each package.
2. **The token:** it opens the npm Access Tokens page and says how to generate the granular token (read and write on all packages, since none exists yet, with "Bypass two-factor authentication" unticked). It reads the token without echoing it, puts it into the user npm config with `npm config set //registry.npmjs.org/:_authToken`, and checks it with `npm whoami`. It refuses to start when npm is already logged in, so the session is the token's alone.
3. **Publish:** what the release workflow's pack and publish jobs do, from the local checkout: `pnpm build`, `pnpm typings:check`, `pnpm changeset pack --out-dir <temporary folder>`, [`pnpm release:dist-tag`](#the-dist-tag) (which writes `latest`, the dist-tag of `master`, into the publish plan and refuses `0.0.0`), a check that the plan holds only `1.0.0-alpha.0` under `latest`, a confirmation, then `pnpm changeset publish --from-pack-dir <temporary folder>`, which may ask for an npm one-time password. It then checks that `npm view <package> dist-tags.latest` answers `1.0.0-alpha.0` for each package, polling for about five minutes, since a brand-new package can take that long to show. When it still does not show after a publish that succeeded, the wizard says it may still be propagating and asks whether to keep waiting; declined, it stops, and a re-run resumes from there once npm shows it. Last, it offers to push each package's git tag `<package>@1.0.0-alpha.0` that `changeset publish` created locally and `git ls-remote --tags origin` does not list, the tags of an earlier run included.
4. **Each package** (four stages): it opens `https://www.npmjs.com/package/<package>/access`, prints the trusted publisher to add (GitHub Actions; organization or user `phmilk`, repository `reforged-ts`, workflow filename `release.yml`, no environment, direct `npm publish` allowed), then has the maintainer set "Require two-factor authentication and disallow tokens" under Publishing access.
5. **Revoke the token:** it opens the Access Tokens page, waits for the token to be deleted, checks that `npm whoami` is refused with a 401, and removes the token from the npm config.

It stops at the first failed check, saying what to fix. What npm's CLI cannot show (the trusted publisher, the publishing access, the token's 2FA setting, and the revocation when this run holds no token) it asks the maintainer to confirm. It never stores or prints the token, and removes it from the npm config whenever it exits. It can be re-run after an interruption: a package npm already holds with `latest` at `1.0.0-alpha.0` is not published again, and with all four there it asks for no token and goes on to the tags (it pushes a local tag origin lacks, which an earlier run that stopped before its push left behind) and the npm settings. The dry run runs the read-only checks, only warns about the branch and the working tree, answers every confirmation with yes and opens no browser.

### Packages that come later

`reforged-map` ([#497](https://github.com/phmilk/reforged-ts/issues/497)) joined after the first four were on npm. It goes the same way, alone:

- **Its starting version.** It leaves `private: true` at `0.0.0` with a major changeset of its own. The next `changeset version`, in pre mode, gives it `1.0.0-alpha.0`, whatever the other packages are at; `release/test/versioning.test.ts` proves it with the real configuration.
- **Its peer.** It needs `reforged-types` 1.0.0-alpha.5 or later, the first version that declares the Rawcode types. Its range is `workspace:^`, like every workspace range, so it is published as a caret on the version of `reforged-types` the release holds. That version is 1.0.0-alpha.5 or later, since the changesets that declare Rawcode are versioned no later than the release that first publishes `reforged-map`.
- **The run that stops.** The release run after the Version Packages pull request that versions it stops at [the publish check](#the-publish-check), which names `reforged-map` as not on npm yet. Nothing is published in that run, the other packages of the release included.
- **The human step.** The maintainer runs [the first-publish wizard](#the-first-publish-wizard) in its one-package mode on `master`, which publishes the version `master` holds, then re-runs the failed publish job of that run (`gh run rerun <run id> --failed`) right away: until it publishes `reforged-types`, the `reforged-map` on npm has a peer npm does not hold, and the wizard asks the maintainer to confirm the re-run before it publishes. `changeset publish` skips the `reforged-map` version the wizard published, which npm now holds, and publishes the others. The Template dispatch that follows names `reforged-map` in its `versions`.

`reforged-builtins` ([#509](https://github.com/phmilk/reforged-ts/issues/509)) came after `reforged-map` and goes the same way: it left `private: true` at `0.0.0` with a major changeset of its own, so the next `changeset version` gives it `1.0.0-alpha.0` (`release/test/versioning.test.ts` proves it too). Its peer is `reforged-types` 1.0.0-alpha.5 or later, which npm already holds. The release run after the Version Packages pull request that versions it stops at the publish check, which names `reforged-builtins` as not on npm yet, and the human step is the same, with `--package reforged-builtins`. When the release does not bump `reforged-types`, every peer is on npm and the wizard asks for no re-run confirmation; the failed publish job is re-run after it all the same. The Template does not depend on it yet: it takes the package up in the Object data slice of `reforged-map`.

`create-reforged-map` ([#657](https://github.com/phmilk/reforged-ts/issues/657)), the Creation CLI, came after `reforged-builtins` and goes the same way: it left `private: true` at `0.0.0` with a major changeset of its own, so the next `changeset version` gives it `1.0.0-alpha.0` (`release/test/versioning.test.ts` proves it too). It has no peer and no dependency. The release run after the Version Packages pull request that versions it stops at the publish check, which names `create-reforged-map` as not on npm yet, and every release run after it stops there too until the human step, the same, with `--package create-reforged-map` ([#664](https://github.com/phmilk/reforged-ts/issues/664)). With no peer, the wizard asks for no re-run confirmation; the failed publish job is re-run after it all the same. No Map project depends on it: it is in no matrix row and no Template dispatch, and [the Template gate](#the-template-gate) runs it on every release. The docs write `npx create-reforged-map`, which runs the version on `latest`, the current alpha during the build phase ([Pre mode and the `next` dist-tag](#pre-mode-and-the-next-dist-tag)).

`reforged-studio` ([#840](https://github.com/phmilk/reforged-ts/issues/840)), the Studio, came after `create-reforged-map` and goes the same way: it left `private: true` at `0.0.0` with a major changeset of its own, so the next `changeset version` gives it `1.0.0-alpha.0` (`release/test/versioning.test.ts` proves it too, with the minor of `reforged-map` its Spec, [#829](https://github.com/phmilk/reforged-ts/issues/829), releases beside it). Its peer is `reforged-map`, which npm already holds, required: every read and write of Object data is the map folder reader's, and `reforged-builtins` comes through it. The release run after the Version Packages pull request that versions it stops at the publish check, which names `reforged-studio` as not on npm yet, and every release run after it stops there too until the human step, the same, with `--package reforged-studio` ([#841](https://github.com/phmilk/reforged-ts/issues/841)). Version Packages pull requests merged before that step took it past `1.0.0-alpha.0`, so its first publish is the `1.0.0-alpha.N` `master` holds then, which [the one-package mode](#the-one-package-mode-of-the-wizard) publishes whatever `N` is. When the same release bumps `reforged-map`, as the one that versions it first does, its peer range names a `reforged-map` npm does not hold yet, so the wizard asks the maintainer to confirm re-running the failed publish job right after it; when it does not, every peer is on npm and the wizard asks for no confirmation, and the failed publish job is re-run after it all the same. It is in every matrix row and every Template dispatch, as `reforged-builtins` is, and the Template takes it up after its first publish ([phmilk/reforged-ts-template#145](https://github.com/phmilk/reforged-ts-template/issues/145)).

### The one-package mode of the wizard

```sh
bash release/first-publish.sh --package reforged-map --dry-run  # review: prints every command, publishes nothing
bash release/first-publish.sh --package reforged-map
```

`--package <name>` publishes one package that npm does not hold yet, alone, and leaves the packages already on npm to the release workflow. It publishes the version the package holds on `master`, a `1.0.0-alpha.N` of pre mode whatever `N` is: every release run stops at [the publish check](#the-publish-check) until the package is on npm, but a Version Packages pull request merged in the meantime still bumps the package, as [#863](https://github.com/phmilk/reforged-ts/pull/863), [#868](https://github.com/phmilk/reforged-ts/pull/868) and [#880](https://github.com/phmilk/reforged-ts/pull/880) took `reforged-studio` from `1.0.0-alpha.0` to `1.0.0-alpha.3` before its human step ([#885](https://github.com/phmilk/reforged-ts/issues/885)). Its stages are those of [the wizard](#the-first-publish-wizard), for that package only, with that version where the wizard has `1.0.0-alpha.0`:

1. **Checks:** the same checks of the checkout and the pre mode, then that the package is in the workspace, not private and at a `1.0.0-alpha.N` (it stops here, pointing at the Version Packages pull request, when it is at `0.0.0` or any other version), and what npm holds for it: nothing, or `latest` at that version on a re-run; it stops when `latest` is at another version. The other packages' versions are not checked.
2. **The token**, as above.
3. **Publish:** the same build, pack and dist-tag, then the publish plan is rewritten to the package's publish entry alone, and the wizard checks that this entry is the package's version under `latest`. It reads the peers and dependencies of the `package.json` packed in the package's tarball and asks npm (`npm view <name>@<range> version`) for each. When npm does not hold one, as `reforged-types` 1.0.0-alpha.5 when the same release bumps it, it says that the package cannot be installed with it until the re-run publish job publishes it, and stops there unless the maintainer confirms re-running that job right after the wizard. `changeset publish --from-pack-dir` then publishes it and tags it `<name>@<version>`. The other packages of the plan are packed but not published. The wait for npm (until `latest` is the package's version) and the tag push are those of the wizard: a re-run after a wait that gave up pushes the package's tag when origin lacks it.
4. **The package:** its trusted publisher and its publishing access.
5. **Revoke the token**, as above.

It ends with the step after it: re-run the failed publish job of the release run that stopped at the publish check.

## The compatibility matrix

The compatibility matrix tells a Map project author which versions of the seven packages, which game Patch and which Toolchain go together. It is generated from the packages and never edited by hand: one row per stable release, only ever appended, written during the version step so the Version Packages pull request shows the row under review (no commit after publishing).

### The version step: `release:version`

`pnpm release:version` is the version step of a release, and the command the release workflow's version job runs: `changeset version` in the repository root, then the docs version stamp, then the matrix generator. When a step fails, the steps after it do not run and the command exits 1. It needs what `changeset version` needs: a GitHub token for the changelog generator (see [Versioning locally](#versioning-locally-the-github-token); CI passes `GITHUB_TOKEN`), and at least one pending changeset. It does not run the major-changeset gate: the gate reads the pending changesets, which `changeset version` consumes, so it runs before this step.

**The docs version stamp.** What the packages link of the docs site names the docs version of their release: the version step writes the label of the library's docs version into the lint plugin's `reforged.docs` field, which every rule's documentation URL reads (`https://phmilk.github.io/reforged-ts/docs/<label>/guides/lint-rules/<rule>`), and into the "For AI agents" links of the eight package READMEs (`https://phmilk.github.io/reforged-ts/docs/<label>/llms.txt` and `llms-full.txt`), so what ships points at its own docs. The label is the library's `major.minor` for a stable version (`1.0` for 1.0.3), the [docs version URL](#the-docs-version-url) of its minor; a prerelease keeps `next`, the working tree's docs, since a docs version is cut only on a stable minor. The stamp fails, writing nothing, when the plugin has no `reforged.docs` field or a README has no `llms.txt` link of that form; run twice, it changes no byte. Its programmatic entry point is `stampDocsVersion` in `release/src/docs-version.ts`. A stable minor's docs version is cut after it is published ([the docs workflow](#the-docs-workflow)), so its links answer from the cut on. One case stays broken: a lint plugin release that adds a rule while the library's minor stays the same is stamped with that minor's label, whose docs version was frozen at its cut, so the new rule's documentation URL answers 404 until the library's next minor is cut.

`pnpm release:matrix` runs the generator alone. It rewrites the three files from the committed JSON, so running it twice, or on another day, changes no byte. Exit codes of both: 0 done, 1 a problem (one line each, then a link here), 2 usage. Their programmatic entry points are `generateMatrix` and `buildMatrix` in `release/src/matrix.ts`.

### What the generator reads and writes

| File                                     | Kind      | What                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release/compatibility/systems.json`     | declared  | The 3.0.0 systems each library minor adds, extended by the maintainer when a tier ships.                                                                                                                                                                                                                                                        |
| `release/compatibility/matrix.json`      | generated | The matrix, the data file the docs site reads ([its shape](#the-json-file-a-stable-shape)).                                                                                                                                                                                                                                                     |
| `website/docs/compatibility/_matrix.mdx` | generated | The table of the docs site's compatibility page: a partial (the underscore keeps Docusaurus from making it a page) that the page imports.                                                                                                                                                                                                       |
| `release/compatibility/matrix.md`        | generated | The same table as a fragment, which the Template's sync workflow fetches at the release's tag, at `https://raw.githubusercontent.com/phmilk/reforged-ts/<tag>/release/compatibility/matrix.md` ([the Template dispatch](#the-template-dispatch)), and splices into the Template README between its markers. The path is stable: do not move it. |

It also reads each publishable package's name, version and `reforged.patch`, the Toolchain pins of the catalog in `pnpm-workspace.yaml` (`typescript`, `typescript-to-lua`, `lua-types`, as written there), the Node floor of the library's `engines.node` (a `>=` range) and `.changeset/pre.json`. The tables list the newest release first; before the first stable release they hold a one-line empty state. Prettier leaves the generated `.md` and `.json` alone (`.prettierignore`), so their bytes are the generator's.

### When a row is added

- **One row per stable release.** A row is identified by the seven package versions. When the workspace's versions have no row, the generator appends one; when they have one (a version step that released nothing new), every field of it but the cut date must still match, and the row is kept as it is, cut date included. A Typings-only release (a new Patch adopted by `reforged-types` alone) gets its own row, with the library version of the row before it.
- **Prereleases produce no row.** In pre mode, or when the library's version is a prerelease, the generator adds nothing and rewrites the files unchanged; it still runs the `reforged.patch` check. A stable library with a prerelease package beside it is an error.
- **The cut date** is the day the version step ran, `YYYY-MM-DD` in UTC.

The generator fails, writing nothing:

- when the `reforged.patch` consistency check fails ([the field](#the-reforgedpatch-field));
- when `systems.json` has no entry for the library's minor (`1.2` for `1.2.0`);
- when the release already has a row whose other contents differ. Rows are never rewritten: a change to what a release was built with (a Toolchain pin, a Patch field) ships in a new release, which gets its own row.

### The systems list

`release/compatibility/systems.json` maps each library minor to the 3.0.0 systems it **adds**; a row covers the systems of its minor and of every earlier minor, in the order declared. 1.0 adds tiers 1 and 2 of [#8](https://github.com/phmilk/reforged-ts/issues/8) and 1.1 adds tier 3. Every library minor needs an entry before it is released, with an empty list when it adds none:

```json
{
  "minors": {
    "1.0": ["Equipment and bag", "Ability cooldowns"],
    "1.1": ["Doodads"],
    "1.2": []
  }
}
```

### The JSON file: a stable shape

`release/compatibility/matrix.json` is the data the docs site builds its compatibility page from. Its shape is stable: fields may be added, but a field is never renamed, removed or given another meaning without bumping `format`.

```json
{
  "format": 1,
  "rows": [
    {
      "library": "1.0.0",
      "typings": "1.0.0",
      "harness": "1.0.0",
      "plugin": "1.0.0",
      "map": "1.0.0",
      "patch": "3.0.0.24268",
      "typescript": "6.0.2",
      "typescriptToLua": "^1.37.1",
      "luaTypes": "^2.14.1",
      "node": "22.13",
      "systems": ["Equipment and bag", "Ability cooldowns"],
      "cutDate": "2026-10-01",
      "docs": "https://phmilk.github.io/reforged-ts/docs/1.0"
    }
  ]
}
```

| Field                                       | Value                                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `format`                                    | `1`, the version of this shape.                                                                      |
| `rows`                                      | One per stable release, oldest first, only ever appended.                                            |
| `library`, `typings`, `harness`, `plugin`   | The exact versions of `reforged-ts`, `reforged-types`, `reforged-test` and `eslint-plugin-reforged`. |
| `map`                                       | The exact version of `reforged-map`, added with its first release without a new `format`.            |
| `builtins`                                  | The exact version of `reforged-builtins`, added with its first release without a new `format`.       |
| `studio`                                    | The exact version of `reforged-studio`, added with its first release without a new `format`.         |
| `patch`                                     | The game Patch, a Build: the library's `reforged.patch`, which is the newest Patch the Typings ship. |
| `typescript`, `typescriptToLua`, `luaTypes` | The catalog pins as written there: TypeScript exact, the others as caret ranges.                     |
| `node`                                      | The Node floor, the version of the library's `engines.node` (`>=22.13` gives `22.13`).               |
| `systems`                                   | The 3.0.0 systems the release covers, from the systems list.                                         |
| `cutDate`                                   | The day the version step ran, `YYYY-MM-DD` (UTC).                                                    |
| `docs`                                      | The docs version URL of the library's minor.                                                         |

### The docs version URL

The docs site keeps one docs version per library minor, labelled by the library's `major.minor` ([#40](https://github.com/phmilk/reforged-ts/issues/40)). A row's URL is `https://phmilk.github.io/reforged-ts/docs/` followed by that label: `.../docs/1.0` for 1.0.0 and 1.0.3 alike. The label is used rather than the empty segment the site gives its newest version, because a row never changes and the newest version stops being the newest. So the site must answer at `/docs/<label>` for its newest version too (a version path or a redirect), and a version the site no longer keeps (it keeps the last three minors of each major) is a dead link the compatibility page should not render as a link. The site also writes each cut version's root page as `docs/<label>/index.html` (`website/versioning.ts`), so a host that takes the label's dot for a file extension and redirects to `/docs/<label>/` still answers; `docusaurus serve` answers 404 at `/docs/<label>` for that reason, while the pages under it answer.

## The major-changeset gate

No stable major of `reforged-ts` ships without its migration guide. `pnpm release:gate` (`release/src/major-changeset-gate.ts`, programmatic entry `majorChangesetGate(root)`) reads the pending changesets in `.changeset/` and the versioned prerelease changesets in `.changeset/pre/`. When any of them bumps `reforged-ts` by a major, or when the next stable version of `reforged-ts` would be its first (1.0.0, a major relative to w3ts 3.x), it requires two things for the version pair of that major:

- the migration page of the pair in the website docs;
- at least one entry of `packages/reforged-ts/migration/renames.json` whose `versions` are the pair, or the pair's no-renames marker.

Missing either fails with a message naming the page path expected and the pair. A minor or a patch of `reforged-ts`, and a major of another package, require nothing.

**A major of `reforged-builtins`.** The gate covers the Built-in objects too (`release/src/builtins-gate.ts`, programmatic entry `builtinsGate(root)`). When a changeset bumps `reforged-builtins` by a major, it requires, for the pair `reforged-builtins@<n>` to `reforged-builtins@<n+1>`, the page `website/docs/migration/reforged-builtins-<n>-to-reforged-builtins-<n+1>.md` and the package's own rename entries for the pair (or its no-renames marker) in `packages/reforged-builtins/migration/renames.json`, a map with the schema of the library's. Each replacement of those entries must resolve against the constants the package emits for its newest Game version (`<Game version>/<kind>.d.ts`); an unresolved one fails, named. `builtins:generate` writes the entries from the record of a Patch: a renamed constant maps the old name to the new one, a constant moved to another kind's object to its new one, and a removed one has no replacement. There is no first stable rule: only a major counts, and the major that releases the package first (to 1.0.0) needs nothing, since no released major precedes it. `release:gate` runs both gates and shows the package's only when it requires something. The docs site's collector reads the library's map alone and leaves a page whose target side names another package to that package's gate.

**The version pair.** Written as the rename map writes it, the package and its major on each side: the previous major to the next one, `reforged-ts@1` to `reforged-ts@2`. The first pair is `w3ts@3` to `reforged-ts@1` (w3ts 3.x to reforged-ts 1.0).

**The page path.** One hand-written page per version pair under the migration section of the docs site ([#40](https://github.com/phmilk/reforged-ts/issues/40)): `website/docs/migration/<from>-to-<to>.md`, each side the package and its major joined by a dash. The first page is `website/docs/migration/w3ts-3-to-reforged-ts-1.md`, served at `/docs/<version segment>/migration/w3ts-3-to-reforged-ts-1`; the page for 2.0 will be `website/docs/migration/reforged-ts-1-to-reforged-ts-2.md`. The same name with `.mdx` also counts. The page follows the structure of [#14](https://github.com/phmilk/reforged-ts/issues/14): install and tsconfig, the old-to-new table (generated from the rename map by the docs build), behaviour changes, Typings changes, what stays the same. The page imports the two sections `docs:collect` generates for its pair, `./_generated/<page name>/renames.md` (the old-to-new table, or the no-renames marker's note) and `./_generated/<page name>/behaviour-changes.md` (from the library's `migration/behaviour-changes.md`); the collector stops the site build when a replacement of the map is not in the library's built declarations, a pair of the map has no page, or a page has no pair in the map.

**The no-renames marker.** A major that removes and renames no public symbol still needs its page, and says so in the rename map with one marker item instead of entries:

```json
{
  "kind": "noRenames",
  "versions": { "from": "reforged-ts@1", "to": "reforged-ts@2" },
  "note": "2.0 raises the supported Patch and renames nothing."
}
```

`renames.schema.json` accepts it, the library's schema test checks it (and that no pair has both entries and a marker), and `eslint-plugin-reforged`'s `no-legacy-w3ts-names` skips it.

**Reading the rename map.** The gate only looks for the pair in the map. The workspace's other readers of the map (the library's tests, the docs site's collector, `data:check`) share one module, `release/src/rename-map.ts`, imported as `reforged-ts-release/rename-map` from the release package's build output, which `pnpm install` writes (the package's `prepare` script builds it), so a consumer's lint and typecheck resolve it before `pnpm build` runs. It loads a map file and checks it against the `renames.schema.json` next to it, parses its symbols, and resolves each replacement against a built declaration entry (`packages/reforged-ts/dist/index.d.ts`), listing the missing ones; `checkRenameMap(file, entry)` does all three. It re-exports `migrationPagePath` from the gate, which stays the one definition of the page path. The library is published and cannot depend on the private release package, so its tests import the module's source by path.

**In pre mode.** While `.changeset/pre.json` has `"mode": "pre"`, the version produced is a prerelease, so the gate reports what is missing and exits zero: alphas keep publishing before the docs site exists. It fails only when the version it would produce is stable: once pre mode is exited (the `pnpm changeset pre exit` pull request, where the 1.0.0 checklist's migration page becomes mechanical) or with no pre state at all.

**Running it.** `pnpm release:gate` takes no arguments. The verdict goes to stdout, or to stderr when it fails; in GitHub Actions (`GITHUB_STEP_SUMMARY` set) a requirement and what is missing are also appended to the job summary. Exit codes: 0 when it passes or only reports (pre mode), 1 when something is missing for a stable version or an input cannot be read (a changeset, `pre.json`, the rename map), 2 on an argument. CI runs it on every pull request and push (`ci.yml`), and the version job of the release workflow runs it before opening the Version Packages pull request.

**`data:check`, between releases.** The gate looks at the pair of the major being released; `pnpm data:check` (`release/src/data-check.ts`, programmatic entry `dataCheck(input)`) checks the whole map against the code on every pull request, in seconds and without building the site. It builds the library, then fails on two things no other check catches:

- an old symbol of the map that `packages/reforged-ts/dist/index.d.ts` still exports: a rename that left the old name in place. `new X(...)` counts when `X` has a public constructor. An entry point, a package name and an entry that keeps its name (a note on changed arguments) are exported on purpose, and so is an old name marked `@deprecated` until the major of its pair (step 1 of [deprecating and removing a symbol](#deprecating-and-removing-a-symbol)); from that major, it is a removal forgotten. Two old names stay although their entry says they are gone, which the map cannot express, so the module lists them with the last major that may export them: `new SyncRequest(...)` (the constructor stays without its data overloads) and `W3TS_HOOK` (kept through 1.x, removed in 2.0);
- a version pair of the map without its migration page at the gate's page path, once the version of `reforged-ts` has reached the pair's target major (its prereleases included). A missing page is reported without failing while pre mode is active, as the gate does.

The schema, the replacements and each pair's entries or marker stay the library's `renames.test.ts`; `async-natives.json` stays `typings:check`'s. Exit codes: 0 when nothing fails, 1 on a violation or an unreadable input, 2 on an argument.

## The Template gate

The Template is the Reference consumer ([ADR 0006](adr/0006-template-owns-code-editor-owns-data.md)): no release reaches npm unless the Template builds, lints and passes its tests against the packed packages, and the packed Creation CLI can create a Map project from it ([ADR 0018](adr/0018-a-creation-cli-makes-a-map-project-from-the-gated-template.md)). `pnpm release:template-gate` checks this. The release workflow runs it between pack and publish, and it runs locally the same way.

It takes a Template checkout and the output folder of `changeset pack`, which holds `publish-plan.json` and the tarballs under `packages/`. It checks each tarball against the plan's integrity. It writes one `overrides` entry per package in the plan into the checkout's `pnpm-workspace.yaml` (the file is created when the Template has none; its other settings stay), pointing at that tarball, and runs `pnpm install --no-frozen-lockfile`. It checks that the Template's own dependencies resolved to the packed versions. Then it runs the Template's scripts by name: `build --mode release`, `lint` and `test`. Then the creation step, below. It stops at the first command that fails, or at the first script the Template lacks, and names it. Exit codes: 0 pass, 1 fail, 2 usage.

**The creation step.** `create-reforged-map` downloads the Template's tarball at the same ref and runs the Template's own `template:detach` ([its README](../packages/create-reforged-map/README.md)), so a change to the Template can break it without a change to the CLI. The step catches that before npm, on every release, whether or not the release publishes the CLI. In a temporary folder, it archives the checkout's `HEAD` with `git archive --prefix=reforged-ts-template/`, the shape of GitHub's tarball of a ref and free of what the steps before it wrote into the checkout. It takes the CLI's tarball from the plan, or packs the workspace's with `pnpm pack` when the plan lacks it (the workspace's install builds it, through its `prepare` script), and unpacks it. The plan's CLI must download the Template ref of the release's channel, read from its `dist/template.js`, or the gate stops before running it; the workspace's, which the release does not publish, is not checked. It runs the packed command with Node alone, since the package has no dependency: `node <unpacked>/package/dist/cli.js gate-map --template <archive> --name gate-map --description "…" --skip-install`, git included (a runner without a git identity takes the staged-files path, which is a success). Then it checks the project: the name and the description in `package.json`, the title `# gate-map` over the description in the README, the description under `AGENTS.md`'s "Your project", no path that the checkout's `template-maintenance.json` lists, and no `template:detach` script. A Template without that script or without that manifest fails the step before the command runs, as a Template line that predates them would. The failure names the command, and the reason after it. The temporary folder is removed afterwards.

**Only the packages of the plan.** The spec ([#46](https://github.com/phmilk/reforged-ts/issues/46)) has the gate install the tarballs of all the packages. It installs those of the publish plan only, deliberately: a package the release does not publish is not packed, and what the Template gets for it from npm is the bytes already published, which are the bytes a Map project installs next to this release. Packing it again would test a build that is never published.

**A package the Template does not depend on yet.** The plan may hold one: `reforged-map` is released before the Template takes it up ([phmilk/reforged-ts-template#68](https://github.com/phmilk/reforged-ts-template/issues/68)), `reforged-builtins` before the Object data slice of `reforged-map`, and `reforged-studio` before phmilk/reforged-ts-template#145. The gate writes its override all the same, and pnpm leaves it unused; the check that the install put the packed version in place covers only the packages the Template depends on.

**The Template ref follows the channel.** The Template is checked out at the Template ref of the [Release channel](#release-channels) of the branch the release runs from: its `main` from `master`, its `next` from `next`. `pnpm release:template-clone --branch <name> --into <dir>` clones it, shallow, and fails naming the branch when the Template has none of that name; `release:template-gate` takes the same `--branch`. The packed Creation CLI downloads the same ref. Its source keeps `main` (`TEMPLATE_REF` in `packages/create-reforged-map/src/template.ts`), the ref a local build downloads, which `release/test/template-ref.test.ts` holds equal to `master`'s Template ref, and its `TEMPLATE_REPOSITORY` equal to the repository the gate clones (`release/src/template-clone.ts`). The pack job writes the channel's ref into the CLI's build output with `pnpm release:template-ref --branch <name>` after the build, then runs `changeset pack` with `pnpm_config_ignore_scripts=true`: `pnpm pack` runs each package's `prepare`, which would build the CLI again from its source and drop the ref. Nothing moves a Template ref by hand, and nothing in the release reads a tag of the Template.

Each Template command runs on the pnpm the Template's `packageManager` pins, as in a Map project, whatever pnpm runs this workspace. pnpm turns its switch to a project's pinned version off in the environment of the scripts it runs, so the gate turns it back on for the Template's commands (`npm_config_manage_package_manager_versions=true`).

### Running it locally

```sh
pnpm run build
pnpm changeset pack --out-dir ../pack
pnpm release:template-clone --branch master --into ../t
pnpm release:template-gate --template ../t --pack-dir ../pack --branch master
```

- Relative paths resolve against the folder you run the command from.
- Keep the clone outside this repository. A Template without its own `pnpm-workspace.yaml` would otherwise be installed as part of this workspace. On Windows, keep its path short: vitest fails at startup when a path under the Template's `node_modules` passes 260 characters.
- The gate leaves the overrides in `pnpm-workspace.yaml`, the build output and any lockfile the install writes in the checkout. Use a throwaway clone.
- Packing an unversioned workspace (every package at `0.0.0`) is fine for a local run, because the overrides replace the Template's ranges. It is never fine for publishing.
- `--branch next` rehearses a release from the Next branch: the Template's `next`. A plan holding the Creation CLI passes only when the CLI was packed after `pnpm release:template-ref --branch` with the same branch, and with the packages' scripts ignored, as the pack job does.
- The creation step needs git and Node on the `PATH`, and runs the workspace's `create-reforged-map` build when the plan does not hold it: `pnpm run build` above builds it.

## Leaving pre mode: the 1.0.0 checklist

Checked by hand, then `pnpm changeset pre exit` in a pull request; the next Version Packages pull request releases 1.0.0 of every package, with the changelogs of every alpha rolled in, on `latest`.

- [ ] The eight build steps of [#14](https://github.com/phmilk/reforged-ts/issues/14) are merged.
- [ ] The TSDoc gate is at error and green.
- [ ] The Template gate is green on the last alpha.
- [ ] The docs site is deployed green from `master`.
- [ ] [The compatibility matrix generator](#the-compatibility-matrix) produces the 1.0.0 row without error.
- [ ] The migration page for w3ts 3.x to reforged-ts 1.0 is present with its `renames.json` entries (the major-changeset gate checks this mechanically: it treats the first stable release of `reforged-ts` as a major).
- [ ] pnpm waits a day before it installs a new version again: `minimumReleaseAge: 1440` in `pnpm-workspace.yaml`, and `minimumReleaseAge: "1 day"` with `internalChecksFilter: "strict"` in `renovate.json5`, so Renovate proposes no version pnpm would refuse. It is off during the build phase ([#221](https://github.com/phmilk/reforged-ts/issues/221)).

## Deprecating and removing a symbol

The deprecation policy of [#46](https://github.com/phmilk/reforged-ts/issues/46), which the checks encode:

1. **Deprecate in a minor.** The symbol keeps working and its TSDoc gains `@deprecated` with a `{@link}` to the replacement (the TSDoc standard, [ADR 0004](adr/0004-tsdoc-standard-with-compiled-examples.md)). In the same pull request, add its `renames.json` entry with the version pair from the current major to the next one (`reforged-ts@1` to `reforged-ts@2` for a symbol deprecated in 1.x), so the lint rule flags the old name and the next migration table lists it.
2. **Remove in the next major.** The major changeset that removes it trips [the major-changeset gate](#the-major-changeset-gate), which requires the migration page of the pair; its entries are already in the rename map.

A symbol is never removed in a minor.

## Support window

Fixes land only on the latest minor of the latest major. There are no maintenance branches and no backports: a bug found in 1.2 once 1.3 is out is fixed in the next 1.3 patch release (or whatever is latest), and 1.2 gets no more releases. Stable releases are only ever cut from `master`; the Next branch carries only the prereleases of the next major ([Release channels](#release-channels)).

## The release workflow

`.github/workflows/release.yml` runs on every push to `master` and to `next`, each on its [Release channel](#release-channels), and its `select` job refuses a release from any other ref. Merging to `master`, or to `next` while a major is prepared, releases, and no one holds a token: the pull requests are opened by the repository's GitHub App, and npm accepts the upload through trusted publishing. A concurrency group per branch (`release-` and the ref) keeps two releases of one branch from versioning or publishing at once; a newer push waits for the running one. A release from `master` and one from `next` may run together, each versioning on its own branch. A release from `next` publishes prereleases only: when [`next-sync`](#keeping-next-up-to-date) has merged into `next` a stable version `master`'s release has not published yet, [`release:dist-tag`](#the-dist-tag) refuses the plan, and the failed run of `next` is re-run once `master`'s release has published it. A dry run has a group of its own (the ref and `-dry-run`), so a rehearsal on `master` never waits behind a release, nor replaces a release run waiting in the group. Each job runs on the Node version of `.node-version` (24) and the pnpm of the root `packageManager` field (12), pins its actions to a commit, restores no dependency cache, and gets only the permissions listed below. The workflow uses the `changesets/action` v2 sub-actions rather than the combined action, so only the publish job can request an OIDC token. The pack job is the exception: it runs `changeset pack` itself rather than the `pack` sub-action, because the sub-action uploads the artifact as it packs, and the publish plan's tags must be rewritten to the channel's dist-tag ([`release:dist-tag`](#the-dist-tag)) before the upload.

<!-- diagram:release generated by pnpm diagrams:generate, never edit by hand -->

```mermaid
flowchart LR
  %% diagram: release
  %% Generated from release.yml: its jobs and their needs, each edge labelled by the modes, as the select job decides them, in which the job it leads to runs, then "if" and what else its condition reads, which select does not decide.
  subgraph release_yml["release.yml"]
    select["select"]
    version["version"]
    version_dry_run["version-dry-run"]
    pack["pack"]
    template_gate["template-gate"]
    publish["publish"]
    docs_cut["docs-cut"]
    template_dispatch["template-dispatch"]
    template_dispatch_dry_run["template-dispatch-dry-run"]
  end
  docs_cut_yml[["docs-cut.yml"]]
  subgraph template["Template: phmilk/reforged-ts-template"]
    sync_yml(["sync.yml"])
  end
  select -->|"version"| version
  select -->|"version (dry run)"| version_dry_run
  select -->|"publish, publish (dry run), version (dry run)"| pack
  select -->|"publish, publish (dry run), version (dry run)"| template_gate
  pack -->|"publish, publish (dry run), version (dry run)"| template_gate
  select -->|"publish"| publish
  pack -->|"publish"| publish
  template_gate -->|"publish"| publish
  publish -->|"publish if needs.publish.outputs.library-tag != ''"| docs_cut
  docs_cut -->|"calls"| docs_cut_yml
  select -->|"publish"| template_dispatch
  pack -->|"publish"| template_dispatch
  template_gate -->|"publish"| template_dispatch
  publish -->|"publish"| template_dispatch
  template_dispatch -.->|"dispatches the release"| sync_yml
  select -->|"publish (dry run), version (dry run)"| template_dispatch_dry_run
  pack -->|"publish (dry run), version (dry run)"| template_dispatch_dry_run
  template_gate -->|"publish (dry run), version (dry run)"| template_dispatch_dry_run
```

<!-- /diagram:release -->

The jobs of `release.yml` and their `needs:`, which `pnpm diagrams:generate` draws from the workflow. Each arrow is a `needs:` entry, labelled by the modes the job it leads to runs in, read from the jobs' conditions: the mode `select` decides, `version` or `publish`, and `(dry run)` on [the dry run](#the-dry-run); in the mode `none`, no job runs after `select`. What else a job's condition reads, which `select` does not decide, follows its modes after `if`: `docs-cut` runs only after a publish that tags the library, when `needs.publish.outputs.library-tag` is not empty, so a publish of the other packages alone cuts no docs. `docs-cut` calls the reusable `docs-cut.yml`, and `template-dispatch` dispatches the release to the Template's `sync.yml`, in `phmilk/reforged-ts-template`.

| Node                                           | Read                                                                                                                                                                                                                  |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `select`                                       | The table below, and [Pre mode and the `next` dist-tag](#pre-mode-and-the-next-dist-tag)                                                                                                                              |
| `version`                                      | [The major-changeset gate](#the-major-changeset-gate), [The version step: `release:version`](#the-version-step-releaseversion), [The Version Packages pull request and CI](#the-version-packages-pull-request-and-ci) |
| `version-dry-run`, `template-dispatch-dry-run` | [The dry run](#the-dry-run)                                                                                                                                                                                           |
| `pack`                                         | [The dist-tag](#the-dist-tag)                                                                                                                                                                                         |
| `template-gate`                                | [The Template gate](#the-template-gate)                                                                                                                                                                               |
| `publish`                                      | [The publish check](#the-publish-check)                                                                                                                                                                               |
| `template-dispatch`, `sync.yml`                | [The Template dispatch](#the-template-dispatch)                                                                                                                                                                       |
| `docs-cut`, `docs-cut.yml`                     | [The docs workflow](#the-docs-workflow)                                                                                                                                                                               |

| Job                         | Runs when                                                      | Permissions                                  | What it does                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | -------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `select`                    | always                                                         | `contents: read`                             | `select-mode`: `version` while a changeset releases something, else `publish` when a publishable version is not on npm, else `none`. Writes the mode to the job summary.                                                                                                                                                                                      |
| `version`                   | mode `version`, never in the dry run                           | `contents: read`, the App                    | Runs `pnpm release:gate` (the [major-changeset gate](#the-major-changeset-gate)), then the `version` sub-action with `pnpm release:version`, which opens or updates the Version Packages pull request on `changeset-release/master`, authored by the App.                                                                                                     |
| `version-dry-run`           | mode `version`, in [the dry run](#the-dry-run) only            | `contents: read`, PRs `read`                 | The version job of the dry run, without the App: the gate and `pnpm release:version` with the job's token, then the would-be pull request in the job summary.                                                                                                                                                                                                 |
| `pack`                      | mode `publish`; in [the dry run](#the-dry-run), also `version` | `contents: read`, PRs `read`                 | `pnpm build`, `pnpm typings:check` (the Typings are what their generator writes), `pnpm release:template-ref` (the channel's Template ref in the Creation CLI's build output), `pnpm changeset pack` without the packages' scripts (the tarballs and the publish plan), `pnpm release:dist-tag`, then uploads the pack folder as the `release-pack` artifact. |
| `template-gate`             | after `pack`                                                   | `contents: read`                             | Downloads the artifact, clones the Template at the channel's Template ref (`pnpm release:template-clone`, outside the checkout) and runs [the Template gate](#the-template-gate).                                                                                                                                                                             |
| `publish`                   | mode `publish`, after `template-gate`, never in the dry run    | `contents: read`, `id-token: write`, the App | Runs `pnpm release:publish-check`, then the `publish` sub-action on the same artifact: `changeset publish --from-pack-dir` from the checkout, no build, then a git tag (`reforged-ts@1.0.0-alpha.1`) and a GitHub Release per published package.                                                                                                              |
| `template-dispatch`         | after `publish`                                                | `contents: read`, the App on the Template    | Downloads the artifact and sends the Template [the release dispatch](#the-template-dispatch).                                                                                                                                                                                                                                                                 |
| `docs-cut`                  | after `publish`, when it published a `reforged-ts` version     | `contents: read`, the App                    | Calls `docs-cut.yml` with that version's tag and the App's key, passed alone by name: [the docs version cut](#the-docs-workflow), on a minor.                                                                                                                                                                                                                 |
| `template-dispatch-dry-run` | in the dry run only, after `template-gate`                     | `contents: read`                             | Writes the payload a release would send the Template to the job summary, and sends nothing.                                                                                                                                                                                                                                                                   |

The jobs that hold the App, `version`, `publish` and `template-dispatch`, run in the environment `app` (`docs-cut` passes the key to `docs-cut.yml`, whose job runs there), the home of the App's key ([Repository variables and secrets](#repository-variables-and-secrets)), and none of them runs in the dry run: its two jobs of their own, `version-dry-run` and `template-dispatch-dry-run`, do without the App, so a dry run rehearses any branch. npm's trusted publisher names no environment, so the publish job's environment changes nothing for npm.

The bytes published are the bytes the Template gate tested: the publish job downloads the artifact the gate downloaded, by its id, and `changeset publish --from-pack-dir` uploads those tarballs as they are. Provenance comes with trusted publishing, because the repository is public.

The tags and the releases are created with the App's token, not the job's default one: a tag created with the default token triggers no workflow. The publish job also outputs the tag of the `reforged-ts` version it published, if any, and the `docs-cut` job then calls `docs-cut.yml` with it, which cuts the docs version of a minor ([The docs workflow](#the-docs-workflow)). The cut runs here, on the release's commit, rather than on the tag's own run: a tag's run is on the tag's ref, which the environment `app` refuses. Admitting the `reforged-ts@*` tags in the environment would reopen the exposure it closes: anyone who can push a tag can push one on a branch's commit, whose workflow would then read the key.

### The dist-tag

`pnpm release:dist-tag --pack-dir <dir> --branch <name>` (`release/src/dist-tag.ts`) sets the `tag` of every entry of the publish plan in a `changeset pack` output to the dist-tag of the [Release channel](#release-channels) of the branch the release runs from: `latest` from `master`, the alphas of the build phase included, and `next` from `next`, whatever Changesets wrote and whatever the pre state. It refuses any other branch, naming both, a plan that publishes a package at `0.0.0`, and, from `next`, a plan that publishes a stable version, naming it: a release from `next` publishes prereleases only, and a stable version reaches `next` when `next-sync` merges `master`'s Version Packages commit before `master`'s release published it, or when a Version Packages pull request is merged into `next` after pre mode exited there. It writes the plan to the job summary as a table. The pack job runs it before the upload, with the branch the `select` job names (a dry run of a branch with no channel rehearses a release from `master`), so the Template gate and the publish job read the same plan. Exit codes: 0 done, 1 a branch with no channel, an unreadable or unversioned plan, or a stable version from `next`, 2 usage.

### The publish check

`pnpm release:publish-check` (`release/src/publish-check.ts`) runs in the publish job before anything is published and fails with one line per missing prerequisite:

- the job cannot request an OIDC token: `permissions: id-token: write` is missing;
- the publishing tool cannot do trusted publishing: only pnpm 11 and later do it (pnpm 10's `publish` never exchanges the job's OIDC token, and npm answers `ENEEDAUTH`). The publish job runs the pnpm of the root `packageManager` field, pnpm 12, so that field must stay on pnpm 11 or later;
- a publishable package is not on npm yet: trusted publishing is configured on an existing package only, so a package's first version is published by hand with [the first-publish wizard](#the-first-publish-wizard).

npm does not expose a package's trusted publisher, so a missing or mismatched one shows only at upload, as an `ENEEDAUTH` or 404 from npm.

### The Template dispatch

Once a release is on npm, the `template-dispatch` job sends the Template (`phmilk/reforged-ts-template`) a `repository_dispatch` of the event type `reforged-ts-release`. The Template's sync workflow (`sync.yml`) listens for it: it applies the release to the Template's files (`scripts/sync.ts`), refreshes the lockfile, builds and checks, then opens the sync pull request a Template maintainer merges.

Every release dispatches, the ones that do not publish `reforged-ts` too: a release of the Typings, the harness, the lint plugin, `reforged-map`, `reforged-builtins` or `reforged-studio` alone changes the Template's ranges. A release of `create-reforged-map` alone does not dispatch: no Map project depends on it, so the Template has nothing to sync; the command says so, writes no body, and the job skips the App token and the request. A dry run never dispatches.

`pnpm release:template-dispatch --pack-dir <dir> --out <file> --branch <name> [--await-npm <minutes>]` (`release/src/template-dispatch.ts`, programmatic entries `templateDispatch(packDir, root, branch)` and `awaitOnNpm(versions, wait)`) writes the request body from the publish plan of the `changeset pack` output, the workspace and the [Release channel](#release-channels) of the branch `<name>`, prints the payload and writes it to the job summary; the job posts the body with `gh api`. Both dispatch jobs pass the branch the `select` job names, as the pack job does for [the dist-tag](#the-dist-tag): a dry run of a branch with no channel writes the payload of a release from `master`. The payload is the one the Template's `parsePayload` accepts, and the Template computes none of it:

| Field        | Value                                                                                                                                                                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tag`        | The release's git tag, `<package>@<version>`: the tag of the first of `reforged-ts`, `reforged-types`, `reforged-test`, `eslint-plugin-reforged`, `reforged-map`, `reforged-builtins` and `reforged-studio` that the release publishes (`reforged-ts@1.0.0-alpha.3`). |
| `branch`     | The Template's branch the sync applies the release to and opens its sync pull request against: the channel's Template ref, `main` from `master` and `next` from `next`, so a release from `next` never opens a sync pull request against the Template's `main`.       |
| `versions`   | The version on npm of each of the seven packages: the plan's for a package the release publishes, the workspace's for the others, which npm already holds. The Template reads the packages it depends on.                                                             |
| `contextUrl` | `https://raw.githubusercontent.com/phmilk/reforged-ts/<tag>/GLOSSARY.md`.                                                                                                                                                                                             |
| `matrixUrl`  | `https://raw.githubusercontent.com/phmilk/reforged-ts/<tag>/release/compatibility/matrix.md`, [the compatibility matrix](#the-compatibility-matrix) fragment at the tag.                                                                                              |
| `llmsUrl`    | `https://phmilk.github.io/reforged-ts/docs/<label>/llms.txt`, where the label is the library's docs version as [the docs version stamp](#the-version-step-releaseversion) names it: its `major.minor`, or `next` for a prerelease.                                    |

**Waiting for npm.** npm lists a version it accepted after a delay, and the Template's sync installs the payload's versions as soon as it starts: dispatched too early, it would install the versions before them. With `--await-npm <minutes>` the body is written only once the registry's install metadata (the document `pnpm update` resolves from) lists every version of the payload, asked every 15 seconds. The job waits up to 10 minutes in a release, and not at all in the dry run, whose versions are not published.

It fails, writing and sending nothing, when the branch has no channel (before reading the plan), the plan publishes no package, one of the seven is in neither the plan nor the workspace, the library version is not a semantic version, or npm does not list a version in time. Exit codes: 0 written, or nothing to dispatch, 1 a branch with no channel, a plan it cannot read or dispatch, or a release npm does not list in time, 2 usage.

The request needs Contents write on the Template: the job mints the App's token for the Template, where the App is installed too ([its prerequisites](#prerequisites-outside-this-repository)), through `.github/actions/app-token` with `repository: reforged-ts-template`.

### The dry run

A rehearsal of the pipeline on the real repository, before the first tokenless alpha and after any change to the workflow or the gates. Start it from the Actions tab (workflow "release", "Run workflow", with "Dry run" ticked, which is the default) or with:

```sh
gh workflow run release.yml --ref master -f dry-run=true
```

It runs `select`, then, by mode:

- `version`: the `version-dry-run` job runs the major-changeset gate and `pnpm release:version` with the job's token, then writes the would-be pull request to its job summary (the changed files, and the diff in a collapsed block) instead of opening it. The pack job applies the same versions before packing, so pack and the Template gate rehearse the release the pull request would publish.
- `publish`: pack and the Template gate, over what `master` holds.
- `none`: nothing after `select`.

After the Template gate, the `template-dispatch-dry-run` job writes the payload a release would send the Template to its job summary.

It never runs the publish job, never opens a pull request and never dispatches to the Template. It never mints the App's token either: the jobs that do run in the environment `app`, which admits `master` and `next` alone, so the dry run has jobs of its own without the App, and runs from any branch. It needs the same Template ref as a release, so it proves that, but not the App: the next release, or a docs or Patch watch rehearsal, does. Unticking "Dry run" is refused outside `master` and `next`.

### Repository variables and secrets

| Name              | Kind                              | Read by                                                                                                                                                           | What                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_CLIENT_ID`   | variable                          | `version`, `publish`, `template-dispatch`, the Patch watch, `cut-version`, the skills update, the board's `labels`, `next-sync`'s `merge`, `next-close`'s `close` | The client ID of the repository's GitHub App ([#48](https://github.com/phmilk/reforged-ts/issues/48)).                                                                                                                                                                                                                                                                  |
| `APP_PRIVATE_KEY` | secret of the environment `app`   | `version`, `publish`, `template-dispatch`, the Patch watch, `cut-version`, the skills update, the board's `labels`, `next-sync`'s `merge`, `next-close`'s `close` | A private key of that App. It lives in the environment `app`, whose deployment branch policy admits `master` and `next` alone, the branches a release runs from, so a run on any other ref is refused it before its first step; every job that mints the App's token runs in it, which `release/test/github-app.test.ts` holds. Stored by the App stages of the wizard. |
| `PROJECT_TOKEN`   | secret of the environment `board` | the board (`board.yml`)                                                                                                                                           | A classic personal access token of the maintainer, scope `project`, expiring in a year: the one token that reaches the user-owned Claim board ([The board](#the-board)). It lives in the environment `board`, whose deployment branch policy admits `master` alone, so a run on any other ref is refused it. Rotated by the board stage of the wizard.                  |

On a branch, then: the release's dry run runs, its jobs of their own doing without the App ([The dry run](#the-dry-run)); the Patch watch's dry run shares the watch's job, so it runs from `master` or `next` only and is refused on any other ref before its first step (a branch's change to the watch is tried with `pnpm patch-watch:plan` and `pnpm patch-watch:report` locally); the docs cut's rehearsal runs from `master` or `next` only, as its job needs the App to push and open its pull request, and is dispatched on `master`, where the docs are cut from.

The environment admits `next` for the release's sake, and so admits every other job that runs in it on `next` too: a dispatch of the Patch watch, the docs cut's rehearsal, the board's `labels` job or the skills update on `next` gets the key as on `master`. A branch `next` exists only while a major is prepared, and its pull requests go through CI and review as `master`'s do.

One environment, `app`, serves every job that mints the App's token, rather than one per workflow: the key is the same in each, and one copy is one secret to rotate. It is not the environment `board`, so the jobs that hold the App never hold the board's token, nor the board's `reconcile` job the App's key: `board.yml`'s `labels` job, which writes the labels of an open Spec with the App, runs in `app` and never holds `PROJECT_TOKEN`. Until the maintainer deletes it, the repository secret `APP_PRIVATE_KEY` from before the environment is still there, readable by a workflow of any branch, but no workflow reads it: each job's `secrets.APP_PRIVATE_KEY` resolves to the environment's copy first.

No npm token exists anywhere. A job that needs a missing one fails at its first step, naming it: the App steps name `APP_CLIENT_ID` or `APP_PRIVATE_KEY`, and the board's run names `PROJECT_TOKEN` at its first read. The Template is public, so the Template clone needs no token.

#### What each token may write

Measured, since a scope's name does not say it, and an Agent holds neither token to try.

- `PROJECT_TOKEN` (classic, `project` alone) writes the project and nothing in a repository, though it reads public issues: a label is refused (#740), and so is `setIssueStatus`, `INSUFFICIENT_SCOPES`, which names `public_repo` (#959). `viewerCanSetStatus` answers `true` to it all the same, so that field predicts nothing. Widening it to `public_repo` was turned down ([ADR 0025](adr/0025-only-a-split-specs-unblocked-tickets-are-worked.md)).
- The App's installation token, minted with `issues: write`, writes labels, comments and `setIssueStatus` in both Board repositories (#740, #796, #959), and does not reach the user-owned project.

### Prerequisites outside this repository

They gate the dry run and the first tokenless publish, not the merge of the workflow:

- **The GitHub App** ([#48](https://github.com/phmilk/reforged-ts/issues/48)): installed on this repository with contents write, pull requests write and issues write (the Patch watch, `patch-watch.yml`, opens its issue with it, and `next-sync.yml` its conflict issue, [Keeping `next` up to date](#keeping-next-up-to-date), and `next-close.yml` closes the Tickets delivered on `next`, [Closing a Ticket delivered on `next`](#closing-a-ticket-delivered-on-next)), and on the Template (`phmilk/reforged-ts-template`, [its #26](https://github.com/phmilk/reforged-ts-template/issues/26)) with contents write, which [the Template dispatch](#the-template-dispatch) needs, and pull requests write, with which the skills update (`skills-update.yml`) opens its pull requests in both repositories ([The weekly update](agents/development-loop.md#the-weekly-update)), and issues write, with which the board's `labels` job writes the labels of an open Spec in both ([The board](#the-board)). An installation grants the App's permissions to every repository it covers. Its client ID and a private key are stored as above. [The repository-setup wizard](#the-repository-setup-wizard) registers, installs, checks and stores it.
- **The eight packages on npm with their trusted publisher**: [the first-publish wizard](#the-first-publish-wizard) publishes `1.0.0-alpha.0` of each of the first four and configures the publisher (repository `phmilk/reforged-ts`, workflow `release.yml`, no environment). The workflow file name is part of that configuration: renaming `release.yml` breaks publishing until every package's publisher is updated. It names no branch, so a release from `next` publishes through the same publisher, unchanged. For `reforged-map`, `reforged-builtins`, `create-reforged-map` and `reforged-studio`, [its one-package mode](#the-one-package-mode-of-the-wizard) does the same with the `1.0.0-alpha.N` `master` holds at their human step.

### The repository-setup wizard

`release/repo-setup.sh` walks the maintainer through the one-off human steps of [#48](https://github.com/phmilk/reforged-ts/issues/48) and of the Claim board ([#529](https://github.com/phmilk/reforged-ts/issues/529)) in one sitting: the GitHub App, Renovate, the repository settings and the board. Run it from the repository root, in Git Bash on Windows or a shell on Linux, on a clean `master` that holds `renovate.json5`, with `gh` logged in as an administrator of the repository and of the Template (holding the `project` scope for the board stage: `gh auth refresh -s project`):

```sh
bash release/repo-setup.sh --dry-run  # review: prints every command, changes nothing
bash release/repo-setup.sh
```

Its stages, in order:

1. **Checks:** git, gh, node and pnpm on the PATH; `gh` logged in with administrator rights on `phmilk/reforged-ts` and on `phmilk/reforged-ts-template`; the checkout on `master`, clean and at `origin/master`; then `pnpm install --frozen-lockfile`.
2. **Register the App:** it opens GitHub's registration page pre-filled by `pnpm github-app url`: name `reforged-ts-bot` (any free name will do), the repository as homepage, no webhook, repository permissions Contents, Issues and Pull requests read and write (Metadata read is implied), no organization or account permission, installable on the maintainer's account only.
3. **Client ID and private key:** it reads the App's **client ID** (not its App ID) and the path of a private key the App's page generates, then checks them with `pnpm github-app check`, which signs a JWT with the key and reads `GET /app` as the App: the credentials belong to one App, owned by `phmilk`, with exactly those permissions and no webhook events.
4. **Install the App:** it opens the App's installation page (Only select repositories, this one and the Template), then checks as the App that it is installed on this repository and on the Template, on selected repositories, with the permissions accepted. Which repositories the installation reaches only GitHub's page shows, so it asks the maintainer to confirm these two alone.
5. **Store them:** `gh variable set APP_CLIENT_ID`; the environment `app`, the key's home, with a deployment branch policy that admits `master` and `next` alone, the branches a release runs from (`PUT .../environments/app` with custom branch policies, then the `master` and `next` branch policies when they are not listed; both idempotent); and `gh secret set APP_PRIVATE_KEY --env app`, the key file on standard input. Then it reads the variable back, checks the policy and finds the secret listed. A repository secret `APP_PRIVATE_KEY` left from before the environment is reported with the command that deletes it, to run once a run of each workflow that mints the App's token is green on `master`; the wizard never deletes it. The key file is kept until the board stage stores it in the Template.
6. **Renovate:** it stops unless `renovate.json5` is on `master`, since Renovate installed before its configuration opens an onboarding pull request. It opens Renovate's installation page, waits up to ten minutes for Renovate's Dependency Dashboard issue, offers to close an onboarding pull request if one was opened anyway (close it, never merge it: its `renovate.json` would take precedence), and asks the maintainer to confirm Only select repositories.
7. **Settings:** `pnpm repo:settings --dry-run` for review, a confirmation, then `pnpm repo:settings`; then it reads back the ruleset `master` (active, on `refs/heads/master`, the required checks of `.github/rulesets/master.json`), the merge settings, the Pages source and the `game-patch` label.
8. **The Claim board:** it creates the environment `board`, the secret's home, with a deployment branch policy that admits `master` alone (`PUT .../environments/board` with custom branch policies, then the `master` branch policy when it is not listed; both idempotent), opens the page of a new classic personal access token (scope `project` only, expiring in a year, never "no expiration"), reads the token hidden and checks it as its holder (the owner's login, the `project` scope among its scopes, an expiration), then `gh secret set PROJECT_TOKEN --env board`, the token on standard input (a repository secret of that name, from before the environment, is deleted on confirmation: a workflow of any branch can read one); `pnpm board:setup --dry-run` for review, a confirmation, then `pnpm board:setup`; the settings the API cannot make, one pause each (the `Board` view's column field, Status; `By assignee` grouped by Assignees; `By parent` grouped by Parent issue, each saved with "Save changes"; GitHub's own `View 1` deleted); the built-in workflows to turn on or off on the project's Workflows page, one step per `By hand: ` line of `pnpm board:setup --dry-run`, on a project the setup just created too, then read back ([The board](#the-board), "The built-in workflows"); then one `pnpm board:reconcile` with the token, which proves its scope. Then the Template's environment `board` ([ADR 0017](adr/0017-board-repositories-reach-the-claim-board-through-a-repository-dispatch.md)), read by its board dispatch: created the same way in `phmilk/reforged-ts-template` with `main` as its one branch policy (an environment that exists is left as it is, only a missing `main` policy added; one that admits every branch stops the wizard, to be fixed on its settings page), and the App's key as its one secret, `gh secret set APP_PRIVATE_KEY --env board --repo phmilk/reforged-ts-template`, from the key file of stage 3 on standard input. When the App stages were skipped, it asks for the key file again (a new key generated on the App's page will do) and checks it with `pnpm github-app check --installed` on the Template; when they stored a new key, the Template's copy is replaced with it. The Template's repository variable `APP_CLIENT_ID` stays where it is. The read-back is the environment `board` with `master` as its one branch policy, `gh secret list --env board` showing `PROJECT_TOKEN`, the Template's environment `board` with `main` alone and `APP_PRIVATE_KEY` listed and `pnpm board:setup --dry-run` planning nothing and naming no workflow to set by hand: the project exists, is public, is linked to both repositories, with its Status options, its views and its built-in workflows as committed.

It ends with what the App unlocks: the Patch watch's rehearsals ([#200](https://github.com/phmilk/reforged-ts/issues/200)) and [human step 5](#human-steps), the release workflow's dry run; and with the board's workflow to watch or start.

It stops at the first failed check, saying what to fix, and never prints the private key or the token. It can be re-run: the App stages are skipped when the variable exists and the environment `app`, admitting `master` and `next` alone, holds the key (unless the maintainer asks to set the App up again, for a new key); when the environment holds the key but its policy admits other branches (`master` alone, as a run before [#1068](https://github.com/phmilk/reforged-ts/issues/1068) left it), it offers to keep the App and its key and only adds the missing branches to the policy, then checks that it admits `master` and `next` alone; when the key is a repository secret from before the environment, it offers to keep the App and only asks for the key file, checks it with `pnpm github-app check --installed` and stores it in the environment, skipping the registration and the installation; Renovate's installation when its Dependency Dashboard exists, the settings when they read back as committed, and the board when its environment, its policy and its secret exist in both repositories and `pnpm board:setup --dry-run` plans nothing (unless the maintainer asks to replace the token: the yearly rotation). The dry run runs `pnpm install` (it only fills `node_modules`), the read-only checks, `pnpm repo:settings --dry-run` and `pnpm board:setup --dry-run`, only warns about the branch, the working tree and a `master` without `renovate.json5`, answers every confirmation with yes, opens no browser and prints the commands that would change something.

### The Version Packages pull request and CI

The Version Packages pull request changes package manifests and changelogs and adds no changeset (it consumes them), so `release:check-changeset` would fail on it. `ci.yml` skips that one step when the pull request's head branch is `changeset-release/master` or `changeset-release/next` of this repository, the branch the `version` sub-action uses from `master` and from `next`; every other check runs on it as on any pull request. The App opens it, so CI does run on it.

Merge it once the release run of the latest push to `master` has finished: that run updates the pull request with every changeset on `master`. A changeset merged after it would stay pending, and when only empty changesets are pending `select-mode` answers `none` even while versions are unpublished. If that happens, delete the stranded empty changesets in a pull request (it changes no package, so it needs no changeset): the next run publishes.

### When a job fails

- `version` or `pack`: fix the cause on `master`; the next push reruns everything.
- `template-gate`: nothing was published. A fix in this repository lands on `master` and its push runs everything again; after a fix in the Template, or a moved Template ref, re-run the failed jobs of the run.
- `publish`: re-run the failed job. The packages the failed attempt did publish got their tags and releases then; npm refuses them a second time and Changesets skips them.
- `template-dispatch`: the release is on npm, and the Template has no sync pull request. Re-run the failed job: it sends the same payload. Or run the Template's sync by hand with the payload of the job's log: `gh workflow run sync.yml --repo phmilk/reforged-ts-template --ref main -f payload='<json>'`.

## The docs workflow

`.github/workflows/docs.yml` keeps the docs site at https://phmilk.github.io/reforged-ts/ as `master` has it, and `.github/workflows/docs-cut.yml`, a reusable workflow the release calls, cuts a docs version on each minor of the library without anyone remembering ([#196](https://github.com/phmilk/reforged-ts/issues/196)). Two jobs, `contents: read` for each workflow:

| Job           | Runs when                                                                                                                                                                                   | Permissions                                         | What it does                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy-next` | a push to `master`                                                                                                                                                                          | `contents: read`, `pages: write`, `id-token: write` | Builds the packages the site reads (`pnpm --filter "reforged-ts-website^..." build`), runs `pnpm docs:build`, uploads `website/build` as the Pages artifact and deploys it to the `github-pages` environment. Concurrency group `pages`, never cancelled: deployments serialise, the newest push last.   |
| `cut-version` | `docs-cut.yml`, called by release.yml's `docs-cut` job with the tag of the `reforged-ts` version the release published; called by `docs.yml` on a dispatch with a `version`, to rehearse it | `contents: read`, the App, in the environment `app` | Mints the App's token, installs, then `pnpm release:docs-cut <tag>` decides. Only `reforged-ts@<major>.<minor>.0` goes on: builds, runs `pnpm docs:version <major.minor>` (which also prunes), commits the cut on `docs-version/<version>` and opens "docs: version <version>" with auto-merge (squash). |

The release calls the cut after its publish job published a `reforged-ts` version, never from the tag's own run: the job holds the App, whose environment `app` admits `master` and `next` alone, and a tag's run is on the tag's ref. A release from `next` publishes prereleases, so its `cut-version` cuts nothing. Every published version starts `cut-version`, and `pnpm release:docs-cut <tag>` (`release/src/docs-cut.ts`, programmatic entry `docsCut(tag)`) prints its decision as one JSON object: `{"cut":true,"version":"1.1.0","label":"1.1"}`, or `{"cut":false,"reason":"…"}` for a prerelease (`reforged-ts@1.0.0-alpha.3`: its docs are Next), a patch (`reforged-ts@1.0.1`: the docs version `1.0` is cut on `1.0.0`), build metadata or a tag that names no version. A tag that cuts nothing ends the job with a notice, green. Exit codes: 0 the decision, 2 usage.

Each caller, the release's `docs-cut` job and `docs.yml`'s `cut-version`, passes the App's key alone, by name (`APP_PRIVATE_KEY: ${{ secrets.APP_PRIVATE_KEY }}` under its job's `secrets`, never `secrets: inherit`), which `docs-cut.yml` requires, so a caller without it fails at startup, naming the secret. An environment secret reaches a called job only when its caller passes it, and is empty otherwise, even when the job declares the environment ([#554](https://github.com/phmilk/reforged-ts/issues/554), [#571](https://github.com/phmilk/reforged-ts/issues/571)). Passed, `cut-version` receives the value of the environment `app`, and the token action is the only step that receives it. `release/test/github-app.test.ts` holds the declaration and both maps.

The cut starts from the release run's commit, the one the publish job tagged, so the docs are frozen as the release left them. The App opens the pull request, so CI runs on it, and its auto-merge merges it once both CI legs pass; it changes no publishable package, so it needs no changeset. The App's merge is a push to `master`, which runs `deploy-next`: the new version is live a few minutes later. The site's side of the cut, the retention rule included, is in [`website/README.md`, "Docs versions"](../website/README.md#docs-versions).

**Rehearsal.** A dispatch of `docs.yml` calls the same workflow: it cuts the version it is given from `master` and opens the same pull request, then turns auto-merge off again at once: the rehearsal proves the step and never merges a throwaway version. Use a version the site does not keep yet and whose label the retention rule keeps (such as `1.99.0`), then close the pull request and delete its branch. Dispatch it on `master`, where the docs are cut from: the cut's job runs in the environment `app`, which refuses any ref but `master` and `next` before its first step.

```sh
gh workflow run docs.yml --ref master -f version=1.99.0
```

**When a job fails.** `deploy-next`: the site keeps the previous deployment; fix the cause on `master`, or re-run the job. `cut-version`: nothing is merged. A caller that does not pass the App's key fails at startup, naming `APP_PRIVATE_KEY`: pass it by name, as above. Delete the branch `docs-version/<version>` if it was pushed (a re-run pushes it again), close its pull request if one was opened, then re-run the release's failed `docs-cut` job. A re-run publish job that published the library on its first attempt outputs no tag, so no cut follows it: run `pnpm docs:version <major.minor>` on the tag's commit and open the pull request by hand.

## The board

The Claim board is one Projects (v2) project on the owner's account, public, over both repositories: every open issue of `phmilk/reforged-ts` and `phmilk/reforged-ts-template` with a Status derived from GitHub state, written by its one workflow, `board.yml`, its single writer ([ADR 0016](adr/0016-the-assignee-is-the-claim-and-the-board-is-a-derived-view.md)): the reconcile writes the Status, and the labels job the label pair of an open Spec ([ADR 0025](adr/0025-only-a-split-specs-unblocked-tickets-are-worked.md)) and the coverage check's comment on a Spec whose Tickets are all closed ([ADR 0023](adr/0023-a-spec-carries-every-login-on-its-tickets-and-the-last-tickets-merger-closes-it.md)). The protocol itself is the Claim section of [`docs/agents/issue-tracker.md`](agents/issue-tracker.md#claim), and nothing in it requires reading the board. Nobody moves a card by hand.

```mermaid
flowchart LR
  %% diagram: claim-board
  subgraph library["phmilk/reforged-ts"]
    issues["issues: opened, reopened, closed, deleted, transferred, assigned, unassigned, labeled, unlabeled"]
    pull_requests["pull_request_target into master: opened, reopened, closed, edited, converted_to_draft, ready_for_review"]
    hourly["schedule: hourly"]
    by_hand["workflow_dispatch: by hand"]
    claim_dispatch["claim.yml, the claim check: job dispatch of claim-check.yml"]
    board_dispatch["board-dispatch.yml, job dispatch: refuses a repository off its list"]
    labels["board.yml, job labels: one concurrency group board, checks out master"]
    app_environment["environment app: APP_PRIVATE_KEY, admits master and next alone"]
    board_labels["pnpm board:labels: the label pair of each open Spec, then the coverage check of each Spec whose Tickets are all closed"]
    board["board.yml, job reconcile: after the labels, whatever they did; checks out master"]
    environment["environment board: PROJECT_TOKEN, admits master alone"]
    reconcile["pnpm board:reconcile: the single writer of Status"]
  end
  subgraph template["the Template: phmilk/reforged-ts-template"]
    template_events["issues and pull_request_target into main, the same types as board.yml"]
    template_board["the Template's caller: board.yml, job dispatch"]
    template_claim["claim.yml, the claim check: job board-dispatch of claim-check.yml"]
    template_environment["environment board: APP_PRIVATE_KEY, admits main alone"]
  end
  github["GitHub state: every open issue of both Board repositories, every item of the Claim board"]
  claim_board["the Claim board: one Status per item"]
  issues --> labels
  pull_requests --> labels
  hourly --> labels
  by_hand --> labels
  claim_dispatch -->|"after an assignment it makes: gh workflow run board.yml"| labels
  template_events --> template_board
  template_board -->|"calls board-dispatch.yml@master"| board_dispatch
  template_claim -->|"after an assignment it makes: calls board-dispatch.yml@master"| board_dispatch
  template_environment -.->|"the App's key, passed by name"| board_dispatch
  board_dispatch -->|"repository_dispatch board-repository-event, an empty payload"| labels
  labels --> board_labels
  app_environment -.->|"the App's token over both repositories, issues write"| board_labels
  board_labels -->|"needs-split with no sub-issue, ready-for-agent with one: only the differences"| github
  board_labels -->|"one comment of the verdict per Spec, edited when it changes; closes nothing"| github
  labels -->|"then"| board
  board --> reconcile
  environment -.->|"PROJECT_TOKEN, refused on any other ref"| reconcile
  reconcile -->|"reads everything, on every run"| github
  reconcile -->|"writes only the differences: a card moved by hand is put back"| claim_board
```

Every trigger runs the same full reconcile, which reads every open issue and every item from GitHub and writes only what differs, so no event carries data, a missed one is caught by the next run, and a card moved by hand is put back: that is why nobody moves one. A Board repository other than this one reaches `board.yml` only through `board-dispatch.yml`, since no event of it reaches this repository.

| Node                                                                  | Read                                                                                                                                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issues`, `pull_request_target`, `schedule`, `workflow_dispatch`      | "The workflow" below: each trigger, and why the pull-request events are `pull_request_target` into `master`                                                                   |
| `claim.yml`, job `dispatch` of `claim-check.yml`                      | "The workflow" below, its last sentence; the check itself: "The check" in the [Claim section](agents/issue-tracker.md#claim)                                                  |
| `board-dispatch.yml`                                                  | "The reusable dispatch" under "The other Board repositories" below; [ADR 0017](adr/0017-board-repositories-reach-the-claim-board-through-a-repository-dispatch.md)            |
| `board.yml`, jobs `labels` and `reconcile`                            | "The workflow" below                                                                                                                                                          |
| environment `board` of this repository                                | "The workflow" below: what keeps the token on `master`'s code alone                                                                                                           |
| environment `app` of this repository                                  | "The workflow" below; [Repository variables and secrets](#repository-variables-and-secrets)                                                                                   |
| `pnpm board:labels`                                                   | "The labels", "The Issue status" and "The coverage check" below                                                                                                               |
| `pnpm board:reconcile`                                                | "The reconcile" below                                                                                                                                                         |
| the Template's caller, its events                                     | "The Template's caller" under "The other Board repositories" below                                                                                                            |
| the Template's `claim.yml`, job `board-dispatch` of `claim-check.yml` | "The claim check" under "The other Board repositories" below                                                                                                                  |
| the Template's environment `board`                                    | "The Template's environment `board`" under "The other Board repositories" below                                                                                               |
| GitHub state                                                          | "Members and archiving" below: what the reconcile reads                                                                                                                       |
| the Claim board                                                       | "The definition is code" and "The rules" below: the project and how each Status is derived; [ADR 0016](adr/0016-the-assignee-is-the-claim-and-the-board-is-a-derived-view.md) |

**The definition is code.** `release/src/board.ts` holds the title (`Reforged-TS`, how the project is found among the owner's projects), the Status field (the built-in single select rewritten in place to six options, Backlog, Ready, Blocked, In progress, In review and Done, in that order, each with a colour and a one-line description), the three views (`Board`, a board by Status, with Assignees, Labels and Parent issue on each card; `By assignee` and `By parent`, tables with the columns Title, Assignees, Status, Repository, Labels, Parent issue, Sub-issues progress and Linked pull requests), the project README (the rules in prose, "nothing here is moved by hand", the link to the Claim section), the public visibility, the links to both repositories, which list the board in each Projects tab, and the project's built-in workflows with the state of each ("The built-in workflows" below). The Board view's column field (Status) and the tables' group-by (Assignees, Parent issue) have no API, and a built-in workflow's state has a read and no write: they are set once by hand, as the board stage of the repository-setup wizard lists them. A rename of the project on GitHub changes `BOARD_TITLE` and the project together: under any other title the reconcile finds no project and the setup would create a second one. `board.ts` is the entry point of five modules beside it, one per subject, and re-exports what they hold: `board-definition.ts`, `board-issues.ts` (the issue model and the rules), `board-reconcile.ts`, `board-labels.ts` and `board-request.ts`.

**The setup.** `pnpm board:setup` makes the project match the definition through the GraphQL API, as the `gh` login, which must be the owner's and hold the `project` scope (`gh auth refresh -s project`; a login with `repo` alone is refused). It finds the project by its title and creates it when it is missing, else updates it in place, and only what differs: the Status options are rewritten when a name, a colour or a description differs (every option is sent, since the list replaces the set; an existing one, matched by name, carries its id, so the items keep their value, and an option new to GitHub gets its items' values back from the reconcile's next run), a missing view is created and a drifted view's name, layout or visible fields updated, a missing repository link added, the visibility and the README restored. A project that matches draws no request, so it can be re-run. A built-in workflow whose state differs from the definition draws none either, since the API cannot set it: the setup names it on a `By hand: ` line ("The built-in workflows" below). On a project it creates, GitHub's default view (`View 1`) stays as a fourth view, to delete by hand. `pnpm board:setup --dry-run` prints every request and sends none; when GitHub cannot be read (no `gh` login, no `project` scope), it prints the plan that creates everything, with a note, so the dry run never needs the token. Exit codes: 0 applied (or planned), a workflow to set by hand included, 1 the state cannot be read, the login is not the owner's or a request failed, 2 usage.

**The built-in workflows.** A project comes with workflows of its own, which write as `github-project-automation`, beside the reconcile. The definition names each one and whether it is on (`BOARD_WORKFLOWS`, [#968](https://github.com/phmilk/reforged-ts/issues/968)), by one test: a workflow stays on only when it can never write a value the rules would not, so the reconcile stays the single writer of every value the rules can dispute.

| Workflow                       | State | Why                                                                                                                                  |
| ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Auto-add sub-issues to project | on    | Harmless: the reconcile classifies what it adds, and adds every open Member itself.                                                  |
| Item closed                    | on    | It writes Done on a closed issue, which is the rule, within seconds: it can never disagree.                                          |
| Item added to project          | off   | The reconcile gives an added item its Status.                                                                                        |
| Auto-close issue               | off   | It closes an issue whose card becomes Done, so a card moved by hand would close its issue, and the board closes no issue (ADR 0016). |
| Pull request linked to issue   | off   | It writes In review on a draft pull request, which the rule keeps In progress; the reconcile writes In review itself.                |
| Pull request merged            | off   | It acts on a pull request's item, and a pull request is not a Member.                                                                |

The API reads a workflow's state (`ProjectV2.workflows`) and cannot set it: its one workflow mutation is `deleteProjectV2Workflow`, which the setup never sends. So a difference is a hand step, not a request: `pnpm board:setup`, with or without `--dry-run`, prints the project's Workflows page (`<the project's URL>/workflows`) and one `By hand: ` line per workflow to turn on or off there, outside the count of requests, and a project whose workflows match prints none. A workflow GitHub lists that the definition does not name is reported the same way, to be given a state in `BOARD_WORKFLOWS`, since GitHub may add one, and so is one the definition has on that GitHub no longer lists. The board stage of the repository-setup wizard lists those lines as steps, on a project the setup just created too, and reads them back.

**The rules.** Every value of Status is derived from GitHub state, precedence top-down, the first rule that matches wins:

| Status        | Rule                                                                                                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Done          | the issue is closed                                                                                                                                                                                                                                                                                 |
| In review     | an open Closing pull request that is not a draft, into `master` or into `next`, read from the pull request's own state (a merged one still references the issue and does not count)                                                                                                                 |
| In progress   | it has an assignee: the Claim. A draft pull request keeps it here                                                                                                                                                                                                                                   |
| (parent rule) | it has open sub-issues and none of the above applies: the highest value among its open sub-issues by Backlog < Blocked < Ready < In progress < In review, each sub-issue by these same rules, so a map takes its specs' highest and a spec its tickets'; a Template ticket of a library spec counts |
| Blocked       | it has an open blocker (`issueDependenciesSummary.blockedBy`), whatever its labels                                                                                                                                                                                                                  |
| Backlog       | `needs-split`: an unsplit Spec, whatever its other labels. An open Spec's labels are read here and below as `specLabelsOf` derives them ("The labels" below), so an unsplit Spec still `ready-for-agent` is Backlog already                                                                         |
| Ready         | `ready-for-agent`, `ready-for-human`, or an open child of a `wayfinder:map` (a frontier ticket)                                                                                                                                                                                                     |
| Backlog       | everything else: `needs-triage`, `needs-info`, no label, a parent with no open child                                                                                                                                                                                                                |

The rules are `statusOf` in `release/src/board.ts`, a pure function of the issue and its context (its assignees, its open Closing pull requests, into `next` too ([Closing a Ticket delivered on `next`](#closing-a-ticket-delivered-on-next)), its open blockers, its labels, an open Spec's as derived, its parent's labels, its sub-issues), and `release/test/board-issues.test.ts` pins every row with its cases, beside the row's text: the test fails when this table and that text differ, so a rule's cases and its row are edited side by side.

**Members and archiving.** Every issue of both repositories that no bot but the App (`BOARD_APP_LOGIN`) authored is a Member from the moment it opens, with or without an item yet, and once closed for as long as its item stays: the App's New Patch reports are, Renovate's Dependency Dashboard is not, and Renovate's and "Version Packages" pull requests are pull requests, out already ([#655](https://github.com/phmilk/reforged-ts/issues/655)); specs and maps as parents, whose sub-issues are Members like any other issue: the reconcile adds each one, whether or not "Auto-add sub-issues to project" did first. An item that holds anything else, a pull request, a bot's issue, an issue of a third repository, a draft or a redacted item, is removed. A closed issue is never added; a closed issue's item stays Done until the issue's own `updatedAt` (a project write does not move it) is fourteen days old, then it is archived; an archived item whose issue is open again is unarchived. What the project's built-in workflow "Auto-add sub-issues to project" adds, the reconcile classifies like any other item ("The built-in workflows" above).

**The labels.** `pnpm board:labels` gives every open Spec of both repositories its pair of labels ([ADR 0025](adr/0025-only-a-split-specs-unblocked-tickets-are-worked.md)): with no sub-issue, open or closed, it is unsplit, so `needs-split` in and `ready-for-agent` out; with one or more, the reverse. A Spec carrying another triage label (`ready-for-human`, `needs-triage`, `needs-info`, `wontfix`) keeps it and gets or loses `needs-split` alone. A split made by any skill, or by hand, flips the pair within the hour. The rule is `specLabelsOf` in `release/src/board.ts`, pure, which the Status rules read too, so that a Status never waits on a label write; `planBoardLabels` turns it into one add and one removal at most per Spec, in that repository's own labels; a Spec already right draws no request. It stops, naming it, on a label missing from a repository: `pnpm repo:settings` creates `needs-split` in this one, and the Template's was created by hand. The token is `LABELS_TOKEN`, else, locally, the `gh` login's (it says which); `PROJECT_TOKEN` writes no label.

**The Issue status.** Between the labels and the coverage check, `pnpm board:labels` mirrors each Status into the Issue status, the status GitHub shows on the issue itself (#958): every open Member ("Members and archiving" above) gets the Issue status its Status maps to, the Status `statusOf` derives, as the reconcile does.

| Status on the Claim board | Issue status |
| ------------------------- | ------------ |
| Backlog                   | Backlog      |
| Blocked                   | Todo         |
| Ready                     | Todo         |
| In progress               | In progress  |
| In review                 | In review    |
| Done                      | no write     |

Only an open issue is written, and only with one of those four values: `setIssueStatus` closes or reopens an issue when the value calls for it, so a closed issue keeps the Issue status GitHub gave it and the board still closes no issue. An issue that already reads its value draws no request (`planIssueStatuses` in `release/src/board.ts`). Blocked reads Todo because GitHub moves a card when its issue's Issue status takes a value the board's Status has too: measured on #147 on 2026-11-26, Backlog moved a Blocked card to Backlog at once, and Todo, which the board lacks, left it there (#959). The other way was not seen: a Status written on a card left its Issue status as it was (seen on #954's card). So a value picked by hand on an issue may move its card, and the next run restores both; nobody sets it by hand. The App's token writes it, not the reconcile's: `setIssueStatus` needs `public_repo` of a classic token, and `PROJECT_TOKEN` holds `project` alone (#959). The Issue status is a public preview (GitHub's changelog of 2026-11-23), so this mirror may fail and never fails the run. Its fields are read apart from everything else (`readIssueStatuses`: the values of each repository by name, `Repository.planningStatuses`, and each open issue's own, `Issue.status`), so that a field GitHub changes fails neither the labels nor the reconcile. A read GitHub refuses, a request it refuses, a repository without Issue statuses and a value a repository lacks are each a warning on standard output and in the job summary, a refused request's naming the issue and the value, and the requests after it are still sent.

**The Issue status of a parent without an assignee.** The mirror ended a fight over the card of a parent that has no assignee and that the parent rule ("The rules" above) puts In progress, a map with a claimed sub-issue (#993). Before the mirror, `github-project-automation` moved such a card back to Backlog within 2 seconds of every In progress the reconcile wrote: 49 times of 49 on #931, on 2026-11-26. The cause fits what #959 measured: the Issue status of the one unassigned issue read before any write of the mirror was Backlog (the mirror's log on #1000: "was Backlog"), a value the board's Status has too, and GitHub moves a card to such a value. With the parent's Issue status written In progress first, by the `labels` job of the same run, nothing moved the card back: measured on #1000 on 2026-11-26, an unassigned parent with one claimed sub-issue, whose card was written In progress once, by the reconcile, and still read In progress 5 minutes later, after the three runs that followed, with no write by `github-project-automation` until the issue was closed. On #931 each revert came within 2 seconds, so 5 minutes without one is enough to say it ended.

**The coverage check.** After the labels, `pnpm board:labels` comments the coverage check (#796): every open Spec of both repositories with one sub-issue or more and none open is read with its Tickets, as `pnpm spec:check` reads it (`readSpec`, `coverageVerdict`), and gets one comment of the verdict, green with the `gh issue close` command for its repository, red with each gap in the words the CLI prints. The comment is the App's, found by a hidden marker (`VERDICT_MARKER` in `release/src/spec-verdict.ts`; a marked comment by another login is passed over), edited in place when the verdict changes and left alone when it does not, so the hourly run and the labeled events that follow write nothing. A closed Spec, a Spec with an open Ticket and one with no sub-issue get none. It never closes the Spec: the close stays the merger's act ("Closing a Spec" in the [Claim section](agents/issue-tracker.md#claim)), and the comment is the reminder a last Ticket merged by auto-merge would otherwise lack. A Spec it cannot read, or a comment GitHub refuses, is reported on standard error and in the job summary, and the others are still commented. Run by hand with the `gh` login, a comment is that login's, which the App's next run passes over and writes its own: preview with `--dry-run` instead, which prints every request, labels and comments, and sends none. No pass stops another: a label missing, or a label request refused, still leaves the Issue statuses written and the verdicts commented. Exit codes: 0 applied (or planned), an Issue status not written included, 1 the state cannot be read, a label missing, no token, a label or comment request failed or a Spec's check could not run, 2 usage.

**The reconcile.** `pnpm board:reconcile` is the board's single writer of Status. Each run reads every item of the project, archived ones included, and every open issue of both repositories, each issue with its open Closing pull requests through `release/src/closing-pull-requests.ts` (GitHub's link in the same query, and each repository's open pull requests into `next`, listed once per run), computes each item's Status and writes only the differences: the Status values, the items added (each with its Status, on the item the add makes) or removed, the archives and the unarchives; a board that already agrees draws no request, and a card moved by hand is put back. No per-event handlers: the rules are cross-issue (Blocked depends on another issue closing, the parent rule on the children, In review on pull requests), and a full reconcile is idempotent and self-healing. The token is `PROJECT_TOKEN`, else, locally, the `gh` login's (it says which); it fails, naming `board:setup`, when no project has the title. A plan that removes more than ten items in one run is refused, the job summary listing the removals, since a token that sees no issue, or a bug, would otherwise empty the board: when they are right, `pnpm board:reconcile --max-deletes <n>` allows that many. `pnpm board:reconcile --dry-run` prints every request and sends none. Exit codes: 0 applied (or planned), 1 the state cannot be read, no token, a refused plan or a request failed, 2 usage.

**The workflow.** `.github/workflows/board.yml` (`board`) lives in this repository only, since a workflow in the Template would be copied into every generated Map project; the Template's issues are reached through the token. It runs `pnpm board:reconcile` on this repository's `issues` events (opened, reopened, closed, deleted, transferred, assigned, unassigned, labeled, unlabeled) and `pull_request_target` events (opened, reopened, closed, edited, converted_to_draft, ready_for_review) of pull requests into `master` (`branches: [master]`: a `pull_request_target` run is on the base branch's ref, which the environment below refuses on any other, so a Closing pull request into `next` moves its issue's Status at the next run another trigger starts, the hourly one at the latest), on a `repository_dispatch` of type `board-repository-event` from another Board repository (below), hourly (`schedule`, which also drives the archive clock and catches whatever an event missed, and what no event covers: a blocker or a sub-issue added or removed) and by hand (`workflow_dispatch`). One concurrency group, `board`, never cancelled: one run running, one pending that absorbs the events after it, whichever repository they come from. Each run has two jobs. `labels` comes first and runs `pnpm board:labels` with the App's token, minted over both repositories with `issues: write` (what the App already holds), in the environment `app`, the App key's home, whose deployment branch policy admits `master` and `next` alone; it checks out `master` like the reconcile. Its label writes raise `labeled` events, so one more run follows and finds nothing to write. The same job writes the Issue statuses, with the same token ("The Issue status" above). `reconcile` runs after it, whatever it did (`if: ${{ !cancelled() }}`): a Status never waits on a label. Permissions `contents: read`; the token, `PROJECT_TOKEN` in the step's `env`, does every project write and reads the public issues. Two things keep the token on `master`'s code alone. The pull-request events are `pull_request_target`, not `pull_request`: GitHub then takes the workflow file from `master` whatever the pull request's branch holds (a `pull_request` run takes the merge commit's file, so a branch of this repository, Renovate's weekly one included, could rewrite it and send the secret out), and the job checks out `master` explicitly, so a pull request's own `release/src/board.ts` never runs with the token either; a fork's pull request reaches the board at once, since its run holds the secret and runs `master`'s code. And the secret is an environment secret: the job runs in the environment `board`, whose deployment branch policy admits `master` alone, so a run on any other ref (a `workflow_dispatch` of a branch) is refused the secret before its first step. The claim check dispatches it (`gh workflow run board.yml`, from the `dispatch` job of `claim-check.yml`, which holds `actions: write` with the `rerun` job alone) after an assignment it makes in this repository, since an assignment made with `GITHUB_TOKEN` raises no `issues` event; after one it makes in another Board repository, its `board-dispatch` job calls `board-dispatch.yml` instead (below).

**The other Board repositories.** No event of the Template reaches this repository, so each Board repository other than this one tells the board itself ([ADR 0017](adr/0017-board-repositories-reach-the-claim-board-through-a-repository-dispatch.md)), within the run's own time, seconds to a minute:

- **The reusable dispatch.** `.github/workflows/board-dispatch.yml` (`on: workflow_call`), in this repository, sends it a `repository_dispatch` of type `board-repository-event` with an empty payload. `board.yml` reads nothing from the payload: each run reconciles everything from GitHub, as on every other trigger, so the dispatch carries no data and no authority beyond the hourly schedule's, and the run is `master`'s, in the same group and the same environment. Its one job runs in the environment `board` of the calling repository, whose key it reads, and first refuses, red, a caller off its list of Board repositories, before any token is minted; then it mints a token of the GitHub App for `phmilk/reforged-ts` alone, with `contents: write` (what a repository dispatch needs, and what the App already holds), and sends the dispatch with `gh api`. No checkout, no install. The caller passes the key by name (`APP_PRIVATE_KEY: ${{ secrets.APP_PRIVATE_KEY }}` under its job's `secrets`), which `board-dispatch.yml` requires: an environment secret reaches a called job only when its caller passes it, and is empty otherwise (#554). Passed, the job receives the value of the caller's environment `board`, which wins over a repository secret of the same name, and no repository secret is needed. The calling job itself cannot declare an environment.
- **The Template's caller.** `.github/workflows/board.yml` of the Template calls `board-dispatch.yml@master` on the same `issues` and `pull_request_target` types as this repository's `board.yml`, a test on each side holding the lists equal, its pull requests filtered to those into `main` for the same reason (`branches: [main]`, which its test holds too), from one job guarded by `if: github.repository == 'phmilk/reforged-ts-template'`, so a copy in a generated Map project or a fork is skipped, never red. That job passes the key by name (phmilk/reforged-ts-template#82). It has no concurrency group of its own: its runs last seconds, and this repository's `board` group coalesces the reconciles. It is Template maintenance, which a generated Map project deletes.
- **The claim check.** Its `board-dispatch` job calls `board-dispatch.yml` after an assignment the check makes in a Board repository other than this one, which it names (the list of `board-dispatch.yml`, so that a fork of the library, whose claim check runs too, skips it rather than turn red); the job holds `contents: read` alone. `claim-check.yml` accepts the key from its caller, not required, and this job passes it on by name: the Template's claim caller passes it (phmilk/reforged-ts-template#82), the library's passes none. Since this job always passes something on, a claim caller that passes no key is not stopped at startup: it fails in the token action, as an empty key.
- **The Template's environment `board`.** The App's key, the secret `APP_PRIVATE_KEY`, lives in an environment `board` of the Template whose deployment branch policy admits `main` alone; the client ID is the Template's repository variable `APP_CLIENT_ID`. The board stage of [the repository-setup wizard](#the-repository-setup-wizard) makes it. The Template's sync opens its pull request with the App's token from the same environment.

**Adding a Board repository.** What a new one costs:

1. Its caller: a `board.yml` like the Template's, guarded by its own name, with the event types of this repository's `board.yml`, passing the key by name; a claim caller as well, if the Claim protocol's check is to run there, passing it the same way.
2. Its environment `board`, admitting its default branch alone, with the App's key as the secret `APP_PRIVATE_KEY`, and the App's client ID as its repository variable `APP_CLIENT_ID`. The wizard makes the Template's alone: make this one the same way, by hand.
3. The App's installation on it: add it to the installation's selected repositories.
4. Its name in the lists of Board repositories: `BOARD_REPOSITORIES` in `release/src/board.ts` (the board's own: what the reconcile reads and `pnpm board:setup` links), the list in `board-dispatch.yml` and the one of the claim check's `board-dispatch` job, which `release/test/board-workflows.test.ts` and `release/test/claim-check.test.ts` hold equal to `BOARD_REPOSITORIES` minus this repository. Then `pnpm board:setup` links the project to it.

**When it fails.** A dead or expired token: every run fails at its first read, so the scheduled run turns red and the board's `Updated` column stops moving; re-run the board stage of [the repository-setup wizard](#the-repository-setup-wizard) to rotate it (the token expires yearly). A `workflow_dispatch` on another ref fails before its first step: the environment admits `master` alone, so dispatch it with `--ref master`. A card moved by hand is undone by the next run, within the hour. An Issue status GitHub refuses to write turns no run red: the `labels` job ends green with a warning in its summary, naming the issue and the value, and the board is reconciled all the same. Nor does a read of the Issue statuses it refuses: one warning says they could not be read, and none is written. Warnings on every run mean the preview API changed. A red caller run in another Board repository (no key in its environment, a caller that does not pass the key, which fails at startup when it calls `board-dispatch.yml` directly, the App not installed on it, a repository off the list of `board-dispatch.yml`) leaves that repository's cards to the hourly run, as before the dispatch; its red run is the signal. A caller run on another ref than the repository's default branch is refused the key by the environment `board`, before its first step. A failed run leaves nothing half-done that the next run does not redo: each run computes everything from GitHub, so re-run it, or wait for the next one.

## Human steps

Done once each by the maintainer; every release after them is tokenless.

1. For each of the four packages, publish `1.0.0-alpha.0` from a local checkout with a granular npm token protected by 2FA, because npm configures trusted publishing only on a package that exists. [The first-publish wizard](#the-first-publish-wizard), `bash release/first-publish.sh` (`--dry-run` to review it first), walks through steps 1 to 4 and checks what it can; apply [the first versions](#applying-the-versions) before running it.
2. On npm, add the GitHub Actions trusted publisher for each package: repository `phmilk/reforged-ts`, workflow `release.yml`, no environment.
3. On each package, enable "Require two-factor authentication and disallow tokens".
4. Revoke the token.
5. With [the workflow's prerequisites](#prerequisites-outside-this-repository) in place, run [the dry run](#the-dry-run), then merge the next Version Packages pull request to prove the tokenless publish.
6. At 1.0.0, run `pnpm changeset pre exit` in a pull request once [the checklist](#leaving-pre-mode-the-100-checklist) is green.

`reforged-map`, `reforged-builtins`, `create-reforged-map` and `reforged-studio`, which came after the first four, each need steps 1 to 4 once more, for itself: when the release run after its Version Packages pull request stops at the publish check, run `bash release/first-publish.sh --package <name>` (`--dry-run` to review it first) on `master`, which publishes the `1.0.0-alpha.N` `master` holds, then re-run the failed publish job of that run ([Packages that come later](#packages-that-come-later)).
