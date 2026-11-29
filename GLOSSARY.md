# reforged-ts, a fork of w3ts

TypeScript wrappers and utilities over the Warcraft III Lua scripting API, compiled to Lua with typescript-to-lua. This context covers the library itself; consuming map projects and the game engine are outside it.

## Language

**Native**:
A function, type or constant the game exposes to map scripts in Lua (`CreateUnit`, `unit`, `bj_MAX_PLAYERS`).
_Avoid_: game API, JASS function, builtin

**Handle**:
The game's opaque reference to an engine object (`unit`, `timer`, `framehandle`); the thing a Wrapper holds. Its numeric id is a property of the handle, not the handle itself.
_Avoid_: object, pointer, id

**Typings**:
The TypeScript declarations (`.d.ts`) that describe the Natives of one game Patch.
_Avoid_: types, definitions, common.j

**Overlay**:
Hand-curated facts about the Natives (nullability, deprecation, notes) merged over the Typings at generation time; never edited in the generated file.
_Avoid_: patch file, fixups, manual types

**Wrapper**:
A library class that owns one Handle and exposes its Natives as typed members (`Unit`, `Timer`, `Frame`).
_Avoid_: handle class, model, entity

**Static namespace**:
A library class of static members only, over one facility of the whole game rather than one Handle (`Camera`, `Input`, `Terrain`, `File`); a class, not a TypeScript namespace, so the Wrapper coverage report counts its calls.
_Avoid_: singleton, module, utility class

**Owner**:
The Wrapper a Native belongs to: the one whose handle type is the Native's first parameter, or, for a Native with no handle first that returns a wrapped handle type, that type's Wrapper (`CreateTimer` to `Timer`). A Native with neither is unowned.
_Avoid_: owning class, home, target Wrapper

**Wrapper coverage report**:
The generated list, per Wrapper, of the Natives it owns and whether each is covered (some class calls it, not necessarily the Owner), excluded with a reason, or missing; `pnpm check` fails on a missing one.
_Avoid_: coverage (alone, which is test coverage), API audit, native checklist

**System**:
A library utility that wraps no Handle, even when it uses some for its own work (`sync`, `host`, `file`, `binary`, `base64`, `gametime`).
_Avoid_: helper, module, util

**Hook**:
A callback the library runs at an Init stage. `addScriptHook` (before/after `main` or `config`) is the deprecated alias.
_Avoid_: lifecycle hook, init hook, plugin

**Event descriptor**:
A value that knows how to register one game event on a Trigger and how to read that event's payload from the trigger context.
_Avoid_: event type, event enum, listener spec

**Subscription**:
What `on()` returns for one handler and one Event descriptor: it holds the one Trigger `on()` created for them, is owned by the caller and is ended with `destroy()`, which destroys that Trigger only.
_Avoid_: listener, binding, registration

**Init stage**:
One of the four points of a map's initialization (globals, triggers, init triggers, game start) where library and Map project callbacks run, each under `pcall`.
_Avoid_: hook, lifecycle event, main/config

**Guard**:
A check that catches a known Warcraft III scripting pitfall (desync, crash, leak) before it reaches players: at the type level, in the lint plugin, or at run time in Dev mode.
_Avoid_: safety check, validation, sanity check

**Ban list**:
The Natives the lint plugin forbids outright, whatever their arguments, because every call kills the thread, leaks or desyncs (`TriggerSleepAction`, `CreateTimerBJ`); each entry names its reason and a replacement.
_Avoid_: unsafe natives, unsafe (alone), blacklist

**Dev mode**:
The library state set by `Reforged.configure({ devMode: true })` in which runtime Guards are active; off by default and in release builds.
_Avoid_: debug mode, development build, test mode

**Map project**:
A repository generated from the Template that consumes the library to produce a playable map; the Template fixes the versions of its Toolchain and of the reforged-ts packages.
_Avoid_: consumer, user code, game project

**Template**:
The starter repository a Map project is generated from.
_Avoid_: boilerplate, starter kit, example map

**Seed**:
A file the Template ships that becomes the Map project author's own after generation (`AGENTS.md`, `GLOSSARY.md`, the Agent skills); the Template refreshes its copy on each library release, a generated Map project never does.
_Avoid_: template file, scaffold, boilerplate file

**Reference consumer**:
The Template in its role as the Map project every library release must build, with the packed packages, before it is published.
_Avoid_: example project, demo map, integration test

**Template gate**:
The release step in which the Template, as the Reference consumer, builds, lints and passes its tests against the packed packages; no release is published unless it passes.
_Avoid_: integration test, smoke test, Template check

**Creation CLI**:
The package `create-reforged-map` and its command, which makes a Map project from the Template at the line the Reference consumer is gated at: the Template's files, its Seeds prepared with the project name and description, git, the install, the Template's own `template:detach` and a first commit (ADR 0018). It keeps no copy of the Template.
_Avoid_: scaffolder, generator, starter, create command

**Toolchain**:
The tools that turn a Map project's TypeScript into a Lua map script: TypeScript, typescript-to-lua, lint and build.
_Avoid_: build system, pipeline, stack

**Patch**:
A released version of the game, identified by its Build (3.0.0.24268). Typings and library releases are tied to a Patch.
_Avoid_: version, update, release (a library release is not a game patch)

**Build**:
The full four-component number that identifies one Patch (3.0.0.24268); its first three components are its Game version.
_Avoid_: version, patch number, build number

**Game version**:
The first three components of a Build (3.0.0), shared by every Patch released under that number; a Map project selects its Typings by Game version.
_Avoid_: version (alone), Patch (one Game version can span several Builds)

**Patch watch**:
The daily check that notices a new Patch: when jass-history tags a live Build newer than the one the Typings support, it opens a New Patch issue and a draft pull request with that Build's Patch files vendored and the generator run.
_Avoid_: patch bot, patch monitor, Renovate (the dependency bot)

**Drift check**:
A check that fails when a committed generated file differs from what its generator writes from the committed sources (`typings:check`, `builtins:check`); a file a Drift check guards is never edited by hand.
_Avoid_: diff check, consistency check, sync check

**Docs version**:
A frozen copy of the docs site, cut for one minor or major release of the library and labelled by its `major.minor` (`1.0`); the docs of `master`, served as "Next", are not a Docs version.
_Avoid_: docs release, snapshot, versioned docs

**Release channel**:
What a release publishes and what it is checked against, decided by the branch it runs from (ADR 0031): from `master`, every package on the `latest` dist-tag and the Template's `main`; from the **Next branch**, the `next` dist-tag and the Template's `next`.
_Avoid_: release line, track, stream, dist-tag (one part of a channel)

**Next branch**:
The branch `next`, where a major is prepared: cut from `master` in Changesets pre mode (`beta`, then `rc`), released on the `next` dist-tag, and merged into `master` by a human when the major ships, then deleted.
_Avoid_: beta branch, develop, major branch, the `next` dist-tag (what it publishes on)

**Closing pull request**:
A pull request of an issue's own repository that closes it when it merges: into `master` (the Template's `main`), one GitHub links by its closing keywords; into the **Next branch**, where GitHub links none, one whose body's closing keywords name it.
_Avoid_: linked pull request (GitHub's link, which a pull request into the **Next branch** lacks), fixing PR, PR for the issue

**Rawcode**:
The four-character id of one type of object (`hfoo`, `AHbz`), which a map script holds as an integer (`FourCC("hfoo")`).
_Avoid_: object id, type id, fourcc

**Object kind**:
Which of the seven families a type of object belongs to: unit (heroes included), item, ability, buff, destructable, doodad or upgrade; each Rawcode names an object of one Object kind.
_Avoid_: object type, category, rawcode type

**Map folder**:
The folder the World Editor saves a map into, named after the map with its `.w3m` or `.w3x` suffix; it holds the map's data (terrain, Object data, placed units, its `war3map.lua`). A Map project has exactly one.
_Avoid_: map directory, map project (a Map project is the repository), w3x (the packed archive)

**Editor global**:
A global the World Editor declares in a map folder's `war3map.lua`: a `gg_` one for something placed or created in the editor (`gg_unit_H002_0255`, `gg_trg_Melee_Initialization`), or a `udg_` one for a variable of the Variable Editor (`udg_SpawnType`).
_Avoid_: GUI global, editor variable

**Object data**:
A map's definitions of its types of object (units, items, abilities, buffs, destructables, doodads, upgrades), stored in its `war3map.w3u`, `.w3t`, `.w3a`, `.w3h`, `.w3b`, `.w3d` and `.w3q` files, their `war3mapSkin` counterparts (which hold a Custom object's name), and the strings they reference in `war3map.wts`.
_Avoid_: object editor data, w3o

**Game data set**:
The set of Built-in objects a map plays with, which its Game Data Set (Default, Custom, Melee) and its Game Data Version (Reign of Chaos, The Frozen Throne, Forsaken Kingdom) in its options select together; the sets differ in which objects exist and in their stats.
_Avoid_: data set (alone), game data, balance

**Built-in object**:
A type of object the game ships in a Patch, the same in every map that selects the same Game data set (`hfoo`); one a map's Object data modifies keeps its Rawcode and is still a Built-in object.
_Avoid_: native object (a Native is something else), melee object, standard object

**Custom object**:
A type of object that exists only in one map's Object data (`h000`), new or derived from a Built-in object.
_Avoid_: map object, custom unit

**Object Editor**:
The World Editor's editor of Object data; an external editor of Object data is not one.
_Avoid_: OE, object editor (for an external tool)

**Editor form**:
Object data as the 3.0 World Editor itself saves it (localizable strings as `TRIGSTR` references into a sorted and commented `war3map.wts`, each field in the file the editor keeps it in, every object in both files, new string numbers above every existing one), which a World Editor save leaves byte for byte.
_Avoid_: canonical form

**Studio**:
The Toolchain's local app for editing what code does not express well, one area per thing it edits; today Object data, where it creates, edits and deletes any object of a Map project's map folder. It is not the Object Editor.
_Avoid_: external editor, object editor, web editor

**Object definition**:
A type of object declared in a Map project's code rather than authored in an editor: a new Custom object, or a change to a Built-in object the map folder does not already change. It belongs to the code alone, never also to the map folder.
_Avoid_: code object, compiletime object

**Object sync**:
Writing a Map project's Object definitions into its map folder's Object data, so that the World Editor and the Studio show them before a build.
_Avoid_: inject, export, object generation

**Object manifest**:
The Map project's record of which Rawcodes belong to its Object definitions and what an Object sync last wrote for each, and of the objects a sync removed, so a later one can replace, remove or detect a change made outside the code, and tell a removed object a stale World Editor save brought back from a new one.
_Avoid_: lock file, provenance field

**Object adoption**:
Handing an object of the map folder (a Custom object, or a Built-in object the map folder changes) to the code: it becomes an Object definition and enters the Object manifest, while the map folder stays as it was.
_Avoid_: import, convert, export

**Object release**:
The reverse of an Object adoption: an object that belongs to an Object definition goes back to the map folder as the code last defined it, and leaves the code and the Object manifest.
_Avoid_: eject, release (a library release is something else)

**Collaborator**:
A person with push access to one of the two repositories, `phmilk/reforged-ts` or `phmilk/reforged-ts-template`; the maintainer is one.
_Avoid_: contributor (anyone who opens a pull request, push access or not), member (a Member is an issue of the Claim board), dev

**Agent**:
An AI coding agent a Collaborator runs; GitHub sees it as that Collaborator's login, so everything it writes, a Claim included, is the Collaborator's.
_Avoid_: bot (the repositories' GitHub App and Renovate), assistant, AI, session

**Subagent**:
An Agent started by another Agent to carry one bounded task and hand back one report.
_Avoid_: teammate (an agent addressed by name, which keeps talking back), worker, child

**Spec**:
An issue labelled `spec` that states one change whole, its decisions, its tests and its notes; the parent of its Tickets. A Spec is split once it has a Ticket, and only then is any of it worked.
_Avoid_: epic, PRD, map (a wayfinder map is something else)

**Ticket**:
An issue labelled `ticket`, a sub-issue of one Spec, delivered by one pull request.
_Avoid_: task, story, sub-issue (the GitHub link, which a map's children use too)

**Frontier**:
The open Tickets of a Spec with no open blocker, read by the command that lists them (`pnpm spec:frontier`).
_Avoid_: queue, next, backlog

**Coverage table**:
The section of a Spec's body naming, for each item of its decisions, its tests and its notes, the Ticket and the criterion that carry it, read by the coverage check that finds the Spec's gaps (`pnpm spec:check`).
_Avoid_: coverage (alone, which is test coverage), checklist

**Claim**:
The mark that an issue is taken by one login, held while that login is among the issue's assignees. A Spec has no Claim of its own: its assignees are every login that holds or delivered one of its Tickets.
_Avoid_: assignment (the GitHub act; a Claim is what it means), reservation, lock, ownership

**Claim board**:
The one Projects board of the project, over every Board repository, where each open issue shows a Status derived from GitHub state; a view of the Claims, never their source, and nobody moves a card by hand.
_Avoid_: project board (any Projects board), kanban, the board of reforged-ts (it is the project's)

**Member**:
An issue the Claim board holds or is to hold: every issue of a Board repository that no bot but the repositories' GitHub App authored, from the moment it opens, whether or not the board has made its item yet, and once closed for as long as its item stays.
_Avoid_: item (the board's record of a Member, which a new Member lacks until the next run), card (how an item shows)

**Issue status**:
The status GitHub shows on an issue itself, on its page and outside the Claim board; it follows the issue's Status on the Claim board and is never set by hand.
_Avoid_: status (alone, which is the Claim board's Status), state (open or closed), pill

**Board repository**:
A repository whose open issues are on the Claim board; today `phmilk/reforged-ts` and `phmilk/reforged-ts-template`, and the project may add more.
_Avoid_: member repository (a Member is an issue, not a repository), tracked repository

**Agent skill**:
A folder holding a `SKILL.md` that scripts one workflow for an AI coding agent to follow when invoked (`add-wrapper`, `map-feature`).
_Avoid_: prompt, recipe, playbook

**Upstream skill**:
An Agent skill installed unmodified from `mattpocock/skills`, at the version its lock names.
_Avoid_: global skill, vendored skill, external skill

**Skill variant**:
An Agent skill of this repository built from an Upstream skill's steps, under its own name, recording the Upstream skill's version it was built from.
_Avoid_: wrapper (a library class over a Handle), fork, override

**Replaced skill**:
An Upstream skill a Skill variant declares it replaces (`to-spec`, replaced by `write-spec`); kept unmodified, never run or recommended, and named only beside its variant.
_Avoid_: deprecated skill (upstream's own folder of retired skills), disabled skill, overridden skill

**Judgement call**:
A reversible choice an Agent makes on its own, with a reason, where the issue, the docs and the ADRs leave room; listed in the pull request's body, it never holds the merge. A fact only the game can settle is never one: it is measured by a Probe run, or stated as an Open decision.
_Avoid_: assumption, guess, decision (alone)

**Open decision**:
A choice an Agent met that is not its to make: put to the Collaborator as a question when the session can ask, else stated in the pull request's body for a human. Answered, it is decided and holds nothing; while one is open, the pull request does not auto-merge.
_Avoid_: open question, blocker (an issue that blocks a Ticket), TODO

**Probe**:
A TypeScript file of the Probe runner (`probe/probes/<probe>.ts`, named in kebab-case) that runs in the real game to measure what only the game can tell (whether a Native returns nothing, what a `Preload` line survives), and writes what it measures as records of its Result file. It exports `run(p)` and may import the library.
_Avoid_: probe map (the Lua pasted into the World Editor, #9), test, script

**Probe run**:
One run of a built Probe in the game, from start to end by the agent: the build bakes a fresh runId, `probe:run` starts the game on it, passes the screens before the map, ends the game once the Result file ends or stalls, and reads it. A human steps in only to log in to Battle.net when the game asks. A Result file whose runId is not the last build's belongs to no current Probe run.
_Avoid_: session, execution, test run

**Probe Ticket**:
A Ticket labelled `probe`: its work includes a Probe run, so a human may have to log in to Battle.net while it is worked. It is told by its label, never by its body.
_Avoid_: game Ticket, human Ticket

**Probe runner**:
The private workspace package `probe/` and its commands: `probe:build` compiles a Probe into a map folder, `probe:run` runs it in the game end to end, `probe:read` reads its Result file and says how the Probe run ended, `probe:nullability-report` reports a Slice, `probe:nullability-curate` applies a Slice's verdicts to the Overlay.
_Avoid_: harness (the Lua test harness), launcher, probe map

**Result file**:
The file a Probe run writes through `Preload` in the game's `CustomMapData` folder, `reforged-ts\probes\<probe>.txt`, one line per record: a `BEGIN` line naming the Probe, its runId and the Patch of the Typings it was built against, the Probe's records, `PENDING` before a risky step, `ERROR` when the Probe throws, and last a `CHECKPOINT` line or an `END` line with the run's status. A checkpoint is one full rewrite of the file with everything recorded so far, so a crash loses only what came after the last one.
_Avoid_: log, output file, save file

**Nullability sweep**:
Measuring in the game the `returns.nullable` of the 394 handle-returning Natives, in Slices, each reported against the Overlay in `docs/research/nullability-sweep.md` by `pnpm probe:nullability-report <probe>`, which never writes the Overlay, and curated into it by `pnpm probe:nullability-curate <probe>` in one reviewed pull request per group of Slices, and re-run on every Patch adoption, every Slice on the adopted Build.
_Avoid_: nullability audit, null check, nullability test

**Nullability family**:
The kind of handle-returning Native the curation rule types by: whether it may be typed non-null at all, and which cases the Nullability sweep runs before it is. A converter, enum-getter, constructor, registration or intrinsic-property Native may be non-null; an event-response, callback-getter, lookup or optional-property Native is nullable, since by its nature it may have nothing to return.
_Avoid_: category, kind, group (a Slice's case group)

**Placeholder handle**:
A handle the game returns in place of nothing, in a case where the Native could not do what it was asked (an unknown name or rawcode, a removed or destroyed argument), recognisable by an id no successful call of that Native returns (0 or -1). A handle of id 0 that a successful call returns (a converter's integer 0, an enum-getter's constant of integer 0, the first terrain deformation) is not a placeholder.
_Avoid_: sentinel, null handle

**Slice**:
One batch of the Nullability sweep: one Probe, named by what it holds, `nullability-<family>[-<part>]` (`nullability-converters-1`, `nullability-filters`), which declares its Natives of one Nullability family and runs the cases its family's case generator expands, and one section of the sweep's report.
_Avoid_: batch, phase, chunk

**Fixture**:
A factory, inside a Probe, for a Handle in a known state (live, dead, removed, destroyed), built with Natives only, so a case names the state it tests. A **stale handle** is one whose object is dead, removed or destroyed: the Handle is still held, and the object behind it is no longer alive or no longer there.
_Avoid_: setup, mock, Stub (a Native's stand-in in a Test game); test fixture (a file a vitest test reads)

**Crashing case**:
A case of the Nullability sweep in which the game crashed: one Native with one argument value or Handle state (`CreateImage` with image type 2147483647, `GetExpiredTimer` in a trigger's action), on one Build. A Native with a Crashing case is not on the Ban list: its other cases ran.
_Avoid_: unsafe (alone), crash (alone, which is the event, not the case), crashing Native

**Test game**:
The game one test of a Map project runs in: a fresh Lua state with the **Shipped stubs** and the map's script loaded, started by the test. One Test game per test is the isolation rule.
_Avoid_: test world, sandbox, game state (alone)

**Stub**:
The function that answers for a Native in a **Test game**.
_Avoid_: mock, fake, map-specific stub (a Stub a test defines)

**Shipped stub**:
A **Stub** `reforged-test` publishes, as opposed to one a test defines with `stubNative`.
_Avoid_: built-in stub, default stub

**Game action**:
An action of the test API that says what happens in the game (`game.kill`, `game.chat`): it makes the **Event dispatch** the game would make and writes the state its name states.
_Avoid_: simulation, emit, fire (alone, which is `game.fire`, the escape hatch for the events no Game action covers)

**Event dispatch**:
Delivering one event to every Trigger registered for it, as the game would.
_Avoid_: firing (alone, which runs one Trigger), emit, broadcast

**Firing context**:
The answers of the response Natives (`GetTriggerUnit`, `GetKillingUnit`) for the length of one firing.
_Avoid_: event payload (what an Event descriptor reads from it), event data, context (alone)

**Dispatching Native**:
A Native whose **Stub** makes its **Event dispatch** inside the call (`KillUnit`), because a Probe showed that the game fires that event synchronously.
_Avoid_: firing Native, event Native

**Game clock**:
The game time of a **Test game**, which only the test moves. Not `os.clock`, the client's wall clock, and not the `gametime` System behind `getElapsedTime`.
_Avoid_: fake timers, scheduler, clock (alone)

**Recorded call**:
A call of a Native, kept by its **Stub** with its arguments, which a test reads through `expect(Native)` or `calls`.
_Avoid_: mock call, invocation, call log (the library's own tests' list of lines, `stubCalls()`)

**Spy**:
A function made by `fn()`, which keeps its own calls.
_Avoid_: mock (nothing here replaces behaviour), fake, stub (a Stub answers for a Native)

**Caught error**:
An error the library caught from a Map project's callback and reported. A test **expects** it; one is _expected_ or _unexpected_.
_Avoid_: reported error (reads as `Reforged.debug.report()`), failure (the library's word for the report's row, `CallbackFailure`)

**Test control**:
What a test sets on its **Test game** without making anything happen: no event fires and no call is recorded (`game.setLocalPlayer`). Moving the **Game clock** is not one.
_Avoid_: test helper, stub (a Test control answers for no Native)
