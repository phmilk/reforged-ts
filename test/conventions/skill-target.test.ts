// The skill-target check (.claude/hooks/skill-target.mjs, #743): a skill
// pointed at the wrong issue stops before it starts (ADR 0025). Its pure
// parts on hook inputs as Claude Code sends them, then the script itself,
// run with Node and a fake `gh` on the path.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  issueRefOf,
  libraryOnlyVerdict,
  passOutput,
  replacedVerdict,
  requestOf,
  verdict,
} from "../../.claude/hooks/skill-target.mjs";
import { read, root } from "./repository.js";

const LIBRARY = "phmilk/reforged-ts";
const TEMPLATE = "phmilk/reforged-ts-template";

const session = {
  session_id: "ef39ac6c-d50e-4884-88b6-5488b0b01e8c",
  cwd: "C:\\Users\\someone\\a-project",
  permission_mode: "default",
};

// A typed prompt.
const typed = (prompt: string) => ({
  ...session,
  hook_event_name: "UserPromptSubmit",
  prompt,
});

// A call of the Skill tool.
const skillCall = (skill: string, args?: string) => ({
  ...session,
  hook_event_name: "PreToolUse",
  tool_name: "Skill",
  tool_input: args === undefined ? { skill } : { skill, args },
});

describe("requestOf", () => {
  it("reads a typed /implement, /implement-spec, /ship-spec or /split-spec and its arguments", () => {
    expect(requestOf(typed("/implement 734"))).toEqual({
      event: "UserPromptSubmit",
      skill: "implement",
      args: "734",
    });
    expect(requestOf(typed("  /implement-spec #737 please"))).toEqual({
      event: "UserPromptSubmit",
      skill: "implement-spec",
      args: "#737 please",
    });
    expect(requestOf(typed("/ship-spec"))).toEqual({
      event: "UserPromptSubmit",
      skill: "ship-spec",
      args: "",
    });
  });

  it("reads /ship-issues, typed or a Skill tool call, and its arguments", () => {
    expect(requestOf(typed("/ship-issues 1061 1086"))).toEqual({
      event: "UserPromptSubmit",
      skill: "ship-issues",
      args: "1061 1086",
    });
    expect(requestOf(skillCall("ship-issues"))).toEqual({
      event: "PreToolUse",
      skill: "ship-issues",
      args: "",
    });
  });

  it("reads a Skill tool call of one of them, a plugin's prefix aside", () => {
    expect(requestOf(skillCall("split-spec", "737"))).toEqual({
      event: "PreToolUse",
      skill: "split-spec",
      args: "737",
    });
    expect(requestOf(skillCall("reforged:implement"))).toEqual({
      event: "PreToolUse",
      skill: "implement",
      args: "",
    });
  });

  it("reads the other hand-overs of the main flow, /grill-with-docs and /write-spec", () => {
    expect(requestOf(typed("/grill-with-docs the plan"))).toEqual({
      event: "UserPromptSubmit",
      skill: "grill-with-docs",
      args: "the plan",
    });
    expect(requestOf(skillCall("write-spec"))).toEqual({
      event: "PreToolUse",
      skill: "write-spec",
      args: "",
    });
  });

  it("reads nothing else: another skill, another tool, a prompt that only mentions one", () => {
    expect(requestOf(typed("/tdd 734"))).toBeNull();
    expect(requestOf(typed("/implementation 734"))).toBeNull();
    expect(requestOf(typed("please /implement 734"))).toBeNull();
    expect(requestOf(skillCall("tdd", "734"))).toBeNull();
    expect(
      requestOf({
        ...session,
        hook_event_name: "PreToolUse",
        tool_name: "Bash",
        tool_input: { command: "/implement 734" },
      }),
    ).toBeNull();
  });
});

// A typed Replaced skill never starts (ADR 0027): the map of Replaced
// skills comes from the skills' folders, so the stop reads no issue.
describe("replacedVerdict", () => {
  const map = { "to-spec": "write-spec", "to-tickets": "split-spec" };

  it("stops a typed Replaced skill, with or without an issue reference, naming the variant to run", () => {
    expect(replacedVerdict(typed("/to-spec"), map)).toEqual({
      verdict: "block",
      reason:
        "/to-spec is a Replaced skill: `write-spec` replaces `to-spec`, which is never run or recommended (ADR 0027, .claude/hooks/skill-target.mjs). Run /write-spec instead.",
      output: {
        decision: "block",
        reason:
          "/to-spec is a Replaced skill: `write-spec` replaces `to-spec`, which is never run or recommended (ADR 0027, .claude/hooks/skill-target.mjs). Run /write-spec instead.",
      },
    });
    expect(replacedVerdict(typed("/to-tickets #802"), map)).toMatchObject({
      verdict: "block",
      output: {
        decision: "block",
        reason: expect.stringMatching(
          /`split-spec` replaces `to-tickets`.*Run \/split-spec #802 instead\.$/,
        ) as unknown,
      },
    });
  });

  it("stops a plugin's copy of one, and a Skill tool call of one", () => {
    expect(
      replacedVerdict(typed("/mattpocock-skills:to-spec"), map),
    ).toMatchObject({ verdict: "block" });
    expect(
      replacedVerdict(skillCall("mattpocock-skills:to-tickets", "802"), map),
    ).toMatchObject({
      verdict: "block",
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: expect.stringContaining(
            "Run /split-spec 802 instead.",
          ) as unknown,
        },
      },
    });
  });

  it("passes the variant, another skill, and a prompt that only mentions one", () => {
    for (const input of [
      typed("/write-spec"),
      typed("/to-specs"),
      typed("/implement 734"),
      typed("should I run /to-spec?"),
      skillCall("split-spec", "802"),
    ]) {
      expect(replacedVerdict(input, map)).toEqual({ verdict: "pass" });
    }
  });
});

// The line a skill let through adds to the Agent's context (#806): an
// implement names the branch to create on the default branch, then
// /ship-branch and next-step; the other hand-overs of the main flow name
// next-step.
const SHIP_AND_NEXT_STEP =
  "This repository ends every implement with /ship-branch, which reviews the branch, pushes it and opens its pull request, then with the next-step skill, which prints the next steps from the state of the issue, its Spec and its pull request (ADR 0026, .claude/hooks/skill-target.mjs).";
const ON_MASTER = `This session is on the default branch, master: before the first commit, create the work's branch from the remote default, git fetch origin master then git switch -c <type>/<n>-<slug> origin/master, <type> the Conventional Commits type of the work, <n> its issue and <slug> a few kebab-case words of the issue's title. ${SHIP_AND_NEXT_STEP}`;
const handOver = (skill: string) =>
  `This repository ends /${skill} with the next-step skill: when this work is done, run next-step, which prints the next steps of the main flow from the state of the work, its issue and its Spec (ADR 0026, .claude/hooks/skill-target.mjs).`;
const context = (event: string, line: unknown) => ({
  hookSpecificOutput: { hookEventName: event, additionalContext: line },
});

describe("passOutput", () => {
  const implement = (skill: "implement" | "implement-spec") => ({
    event: "UserPromptSubmit" as const,
    skill,
    args: "806",
  });

  it("on the default branch, tells an implement to create <type>/<n>-<slug> from the remote default first, then to end with /ship-branch and next-step", () => {
    const onMaster = { current: "master", default: "master" };
    expect(passOutput(implement("implement"), onMaster)).toEqual(
      context("UserPromptSubmit", ON_MASTER),
    );
    expect(
      passOutput(implement("implement-spec"), {
        current: "main",
        default: "main",
      }),
    ).toEqual(
      context(
        "UserPromptSubmit",
        expect.stringMatching(
          /^This session is on the default branch, main: .*git fetch origin main then git switch -c <type>\/<n>-<slug> origin\/main, .*ends every implement with \/ship-branch.*next-step skill/,
        ) as unknown,
      ),
    );
  });

  it("off the default branch, names /ship-branch and next-step only", () => {
    for (const current of ["feat/806-next-steps-main-flow", ""]) {
      expect(
        passOutput(implement("implement"), { current, default: "master" }),
      ).toEqual(context("UserPromptSubmit", SHIP_AND_NEXT_STEP));
    }
  });

  it("names the branch to create as a condition when git could not read the branches", () => {
    expect(passOutput(implement("implement"), null)).toEqual(
      context(
        "UserPromptSubmit",
        `When this session is on the default branch, first create the work's branch <type>/<n>-<slug> from the remote default (git fetch origin <default>, then git switch -c <type>/<n>-<slug> origin/<default>). ${SHIP_AND_NEXT_STEP}`,
      ),
    );
  });

  it("adds the next-step line to /grill-with-docs, /write-spec and /split-spec, whatever the branch", () => {
    for (const skill of [
      "grill-with-docs",
      "write-spec",
      "split-spec",
    ] as const) {
      expect(
        passOutput(
          { event: "PreToolUse", skill, args: "" },
          { current: "master", default: "master" },
        ),
      ).toEqual(context("PreToolUse", handOver(skill)));
    }
  });

  it("adds nothing to /ship-spec or /ship-issues", () => {
    expect(
      passOutput(
        { event: "PreToolUse", skill: "ship-spec", args: "802" },
        null,
      ),
    ).toBeNull();
    expect(
      passOutput(
        { event: "UserPromptSubmit", skill: "ship-issues", args: "1061" },
        { current: "master", default: "master" },
      ),
    ).toBeNull();
  });
});

// /ship-spec and /ship-issues run from a clone of the library only, where
// their commands live (#1101): elsewhere they stop at once, reading nothing.
const libraryOnly = (skill: string, what: string) =>
  `/${skill} runs only from a clone of the library, phmilk/reforged-ts: this clone has no release/src/, where ${what} (#1101, .claude/hooks/skill-target.mjs). Run /${skill} from the library's clone; it works a Template issue in the Template's checkout beside that clone.`;
const SHIP_SPEC_LIBRARY_ONLY = libraryOnly(
  "ship-spec",
  "pnpm spec:frontier and pnpm spec:check live",
);
const SHIP_ISSUES_LIBRARY_ONLY = libraryOnly(
  "ship-issues",
  "pnpm issues:takeable lives",
);

describe("libraryOnlyVerdict", () => {
  it("stops /ship-spec and /ship-issues on both events in a clone without the library's release package, naming the library's clone", () => {
    expect(
      libraryOnlyVerdict(
        { event: "UserPromptSubmit", skill: "ship-issues", args: "" },
        false,
      ),
    ).toEqual({
      verdict: "block",
      reason: SHIP_ISSUES_LIBRARY_ONLY,
      output: { decision: "block", reason: SHIP_ISSUES_LIBRARY_ONLY },
    });
    expect(
      libraryOnlyVerdict(
        { event: "PreToolUse", skill: "ship-spec", args: "1113" },
        false,
      ),
    ).toEqual({
      verdict: "block",
      reason: SHIP_SPEC_LIBRARY_ONLY,
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: SHIP_SPEC_LIBRARY_ONLY,
        },
      },
    });
  });

  it("passes them in a clone of the library, and every other skill anywhere", () => {
    for (const skill of ["ship-spec", "ship-issues"] as const) {
      expect(
        libraryOnlyVerdict(
          { event: "UserPromptSubmit", skill, args: "" },
          true,
        ),
      ).toEqual({ verdict: "pass" });
    }
    for (const skill of [
      "implement",
      "implement-spec",
      "split-spec",
      "grill-with-docs",
      "write-spec",
    ] as const) {
      expect(
        libraryOnlyVerdict({ event: "PreToolUse", skill, args: "742" }, false),
      ).toEqual({ verdict: "pass" });
    }
  });
});

describe("issueRefOf", () => {
  it.each([
    ["734", { repository: LIBRARY, number: 734 }],
    ["#734 and #735", { repository: LIBRARY, number: 734 }],
    [`${TEMPLATE}#118`, { repository: TEMPLATE, number: 118 }],
    [
      `https://github.com/${TEMPLATE}/issues/118`,
      { repository: TEMPLATE, number: 118 },
    ],
    ["the ticket #12, then 13", { repository: LIBRARY, number: 12 }],
  ])("reads %s", (args, expected) => {
    expect(issueRefOf(args, LIBRARY)).toEqual(expected);
  });

  it("reads none in arguments that name no issue", () => {
    expect(issueRefOf("", LIBRARY)).toBeNull();
    expect(issueRefOf("the conversation, step 2.5", LIBRARY)).toBeNull();
  });
});

/** An open issue #742 of the library: no Spec, no blocker, no sub-issue. */
function facts(more: Record<string, unknown> = {}) {
  return {
    repository: LIBRARY,
    number: 742,
    open: true,
    closedBy: null,
    isSpec: false,
    subIssues: 0,
    coverageTable: false,
    openBlockers: [],
    spec: null,
    ...more,
  };
}

const BLOCKERS = [
  { repository: LIBRARY, number: 9 },
  { repository: TEMPLATE, number: 5 },
];

const SPEC_737 = { repository: LIBRARY, number: 737 };

/** What a blocked issue outside a Spec is told to run instead, the same in both repositories. */
const OUTSIDE_A_SPEC =
  "Run pnpm issues:takeable in a clone of the library for the issues takeable now, and /ship-issues to ship them one after another, or deliver the blockers first.";

describe("verdict", () => {
  it("stops /implement on a Ticket with open blockers, naming them and the Tickets its Spec offers now", () => {
    const result = verdict(
      { event: "UserPromptSubmit", skill: "implement", args: "742" },
      facts({ openBlockers: BLOCKERS, spec: SPEC_737 }),
      ["#740 needs-split", `${TEMPLATE}#118 a Template Ticket`],
      LIBRARY,
    );

    const reason =
      "#742 is blocked by #9 and phmilk/reforged-ts-template#5, still open: a Ticket is implemented once its blockers are closed (ADR 0025, .claude/hooks/skill-target.mjs). Takeable now in its Spec #737: #740 needs-split; phmilk/reforged-ts-template#118 a Template Ticket. Run /implement on one of them instead, or deliver the blockers first.";
    expect(result).toEqual({
      verdict: "block",
      reason,
      output: { decision: "block", reason },
    });
  });

  it("names spec:frontier when the Frontier cannot be read here, and says when none is takeable", () => {
    const blocked = facts({ openBlockers: [BLOCKERS[0]], spec: SPEC_737 });
    const request = {
      event: "PreToolUse",
      skill: "implement",
      args: "742",
    } as const;

    const unread = verdict(request, blocked, null, LIBRARY);
    expect(unread.verdict === "block" && unread.reason).toContain(
      "Run pnpm spec:frontier 737 in a clone of the library for the Tickets to take instead, or deliver the blockers first.",
    );
    expect(unread.verdict === "block" && unread.output).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: unread.verdict === "block" && unread.reason,
      },
    });
    const none = verdict(request, blocked, [], LIBRARY);
    expect(none.verdict === "block" && none.reason).toContain(
      "No Ticket of its Spec #737 is takeable now: deliver the blockers first.",
    );
  });

  it("stops /implement on an issue outside a Spec with open blockers, naming them, then pnpm issues:takeable and /ship-issues", () => {
    const result = verdict(
      { event: "UserPromptSubmit", skill: "implement", args: "742" },
      facts({ openBlockers: BLOCKERS }),
      null,
      LIBRARY,
    );

    expect(result.verdict === "block" && result.reason).toBe(
      `#742 is blocked by #9 and phmilk/reforged-ts-template#5, still open: a Ticket is implemented once its blockers are closed (ADR 0025, .claude/hooks/skill-target.mjs). ${OUTSIDE_A_SPEC}`,
    );
  });

  it("passes /ship-issues, which names no issue to check, whatever the issue", () => {
    expect(
      verdict(
        { event: "UserPromptSubmit", skill: "ship-issues", args: "742" },
        facts({ isSpec: true, open: false, closedBy: "alice" }),
        null,
        LIBRARY,
      ),
    ).toEqual({ verdict: "pass" });
  });

  it.each(["implement", "implement-spec", "ship-spec"] as const)(
    "stops /%s on a Spec with no sub-issue, naming /split-spec",
    (skill) => {
      const result = verdict(
        { event: "UserPromptSubmit", skill, args: "737" },
        facts({ number: 737, isSpec: true }),
        null,
        LIBRARY,
      );

      expect(result.verdict === "block" && result.reason).toBe(
        "#737 is a Spec with no Ticket yet (needs-split): an unsplit Spec is not worked, whole or in part (ADR 0025, .claude/hooks/skill-target.mjs). Run /split-spec 737 first.",
      );
    },
  );

  it("stops /split-spec on a Spec with Tickets and a Coverage table", () => {
    const result = verdict(
      { event: "PreToolUse", skill: "split-spec", args: "737" },
      facts({ number: 737, isSpec: true, subIssues: 6, coverageTable: true }),
      null,
      LIBRARY,
    );

    expect(result.verdict === "block" && result.reason).toBe(
      "#737 is already split: it has Tickets and a Coverage table, so there is nothing to split (ADR 0025, .claude/hooks/skill-target.mjs). Take a Ticket of its Frontier (pnpm spec:frontier 737) with /implement, or check its coverage with pnpm spec:check 737.",
    );
  });

  it("names an issue of another repository in full, in the reason and in the commands", () => {
    const split = verdict(
      { event: "PreToolUse", skill: "split-spec", args: `${TEMPLATE}#90` },
      facts({
        repository: TEMPLATE,
        number: 90,
        isSpec: true,
        subIssues: 2,
        coverageTable: true,
      }),
      null,
      LIBRARY,
    );
    const unsplit = verdict(
      { event: "PreToolUse", skill: "implement-spec", args: "90" },
      facts({ repository: TEMPLATE, number: 90, isSpec: true }),
      null,
      null,
    );

    expect(split.verdict === "block" && split.reason).toBe(
      "phmilk/reforged-ts-template#90 is already split: it has Tickets and a Coverage table, so there is nothing to split (ADR 0025, .claude/hooks/skill-target.mjs). Take a Ticket of its Frontier (pnpm spec:frontier 90 phmilk/reforged-ts-template) with /implement, or check its coverage with pnpm spec:check 90 phmilk/reforged-ts-template.",
    );
    expect(unsplit.verdict === "block" && unsplit.reason).toContain(
      "Run /split-spec phmilk/reforged-ts-template#90 first.",
    );
  });

  it.each(["split-spec", "implement-spec", "ship-spec"] as const)(
    "stops /%s on a closed Spec, saying who closed it",
    (skill) => {
      const result = verdict(
        { event: "UserPromptSubmit", skill, args: "737" },
        facts({ number: 737, isSpec: true, open: false, closedBy: "alice" }),
        null,
        LIBRARY,
      );

      expect(result.verdict === "block" && result.reason).toBe(
        `#737 is closed, by @alice: there is nothing left to ${skill === "split-spec" ? "split" : "work"} on it (ADR 0025, .claude/hooks/skill-target.mjs).`,
      );
    },
  );

  it("passes /grill-with-docs and /write-spec, which name no issue to check, whatever the issue", () => {
    const closedSpec = {
      repository: LIBRARY,
      number: 802,
      open: false,
      closedBy: "alice",
      isSpec: true,
      subIssues: 0,
      coverageTable: false,
      openBlockers: [],
      spec: null,
    };
    for (const skill of ["grill-with-docs", "write-spec"] as const) {
      expect(
        verdict(
          { event: "UserPromptSubmit", skill, args: "802" },
          closedSpec,
          null,
          LIBRARY,
        ),
      ).toEqual({ verdict: "pass" });
    }
  });

  it("stops /implement on a closed Spec too", () => {
    const result = verdict(
      { event: "UserPromptSubmit", skill: "implement", args: "737" },
      facts({ number: 737, isSpec: true, open: false, closedBy: "alice" }),
      null,
      LIBRARY,
    );

    expect(result.verdict === "block" && result.reason).toBe(
      "#737 is closed, by @alice: there is nothing left to work on it (ADR 0025, .claude/hooks/skill-target.mjs).",
    );
  });

  it("stops /implement on a closed Ticket, and says so when its closer is unknown", () => {
    const result = verdict(
      { event: "PreToolUse", skill: "implement", args: "742" },
      facts({ open: false, spec: SPEC_737 }),
      null,
      LIBRARY,
    );

    expect(result.verdict === "block" && result.reason).toBe(
      "#742 is closed: there is nothing left to work on it (ADR 0025, .claude/hooks/skill-target.mjs).",
    );
  });

  it.each([
    ["/implement on a takeable Ticket", "implement", facts({ spec: SPEC_737 })],
    [
      "/implement-spec on a split Spec",
      "implement-spec",
      facts({ number: 737, isSpec: true, subIssues: 6 }),
    ],
    [
      "/split-spec on a split Spec with no Coverage table (the existing-split path)",
      "split-spec",
      facts({ number: 737, isSpec: true, subIssues: 6 }),
    ],
    [
      "/split-spec on an unsplit Spec",
      "split-spec",
      facts({ number: 737, isSpec: true }),
    ],
    [
      "/implement-spec on a blocked Ticket: the rule is /implement's",
      "implement-spec",
      facts({ openBlockers: BLOCKERS }),
    ],
    [
      "/implement on a closed issue that is no Ticket",
      "implement",
      facts({ open: false, openBlockers: BLOCKERS }),
    ],
    [
      "/implement-spec on a closed Ticket: the rule is /implement's",
      "implement-spec",
      facts({ open: false, spec: SPEC_737 }),
    ],
  ] as const)("passes %s", (_name, skill, issue) => {
    expect(
      verdict(
        { event: "UserPromptSubmit", skill, args: "742" },
        issue,
        null,
        LIBRARY,
      ),
    ).toEqual({ verdict: "pass" });
  });
});

// The script itself, run as Claude Code runs it, with a fake `gh` first on
// the path: `gh` for a POSIX shell, `gh.cmd` for Windows' cmd, both running
// a Node script that answers from a fixture file and logs every call.

const script = ".claude/hooks/skill-target.mjs";

const FAKE_GH = `import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const answers = JSON.parse(readFileSync(process.env.FAKE_GH_ANSWERS, "utf8"));
appendFileSync(process.env.FAKE_GH_LOG, args.join(" ") + "\\n");
if (answers.fail) {
  process.stderr.write(answers.fail + "\\n");
  process.exit(1);
}
if (args[0] === "repo") {
  process.stdout.write(answers.repo + "\\n");
} else {
  const body = JSON.parse(readFileSync(0, "utf8"));
  const data = body.query.includes("viewer") ? answers.spec : answers.issue;
  process.stdout.write(JSON.stringify({ data }));
}
`;

// A fake `git` beside it: the branches of answers.git, or a failure.
const FAKE_GIT = `import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const answers = JSON.parse(readFileSync(process.env.FAKE_GH_ANSWERS, "utf8"));
if (answers.git === undefined) process.exit(128);
if (args[0] === "symbolic-ref") {
  process.stdout.write("origin/" + answers.git.default + "\\n");
} else if (args[0] === "branch") {
  process.stdout.write(answers.git.current + "\\n");
} else {
  process.exit(1);
}
`;

interface Answers {
  git?: { current: string; default: string };
  repo?: string;
  issue?: unknown;
  spec?: unknown;
  fail?: string;
}

/**
 * A project with no release package, as the Template's checkout is: an
 * empty folder for `CLAUDE_PROJECT_DIR`.
 */
const templateClone = () => mkdtempSync(join(tmpdir(), "skill-target-tpl-"));

/**
 * Runs the script on `input` with a fake `gh` answering `answers`, in the
 * project `projectDir` (this clone of the library unless told otherwise);
 * returns its exit code, its parsed output (`null` when it printed nothing)
 * and the `gh` calls it made.
 */
function runHook(input: unknown, answers: Answers, projectDir = root) {
  const dir = mkdtempSync(join(tmpdir(), "skill-target-"));
  writeFileSync(join(dir, "fake-gh.mjs"), FAKE_GH);
  writeFileSync(
    join(dir, "gh"),
    '#!/bin/sh\nexec node "$(dirname "$0")/fake-gh.mjs" "$@"\n',
  );
  chmodSync(join(dir, "gh"), 0o755);
  writeFileSync(join(dir, "gh.cmd"), '@node "%~dp0fake-gh.mjs" %*\r\n');
  writeFileSync(join(dir, "fake-git.mjs"), FAKE_GIT);
  writeFileSync(
    join(dir, "git"),
    '#!/bin/sh\nexec node "$(dirname "$0")/fake-git.mjs" "$@"\n',
  );
  chmodSync(join(dir, "git"), 0o755);
  writeFileSync(join(dir, "git.cmd"), '@node "%~dp0fake-git.mjs" %*\r\n');
  writeFileSync(join(dir, "answers.json"), JSON.stringify(answers));
  writeFileSync(join(dir, "calls.log"), "");
  // Windows spells it Path: every spelling goes, one PATH comes back.
  const env: Record<string, string | undefined> = {};
  let path = "";
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase() === "PATH") path = value ?? "";
    else env[key] = value;
  }
  const result = spawnSync(process.execPath, [join(root, script)], {
    cwd: tmpdir(),
    input: JSON.stringify(input),
    encoding: "utf8",
    env: {
      ...env,
      PATH: `${dir}${delimiter}${path}`,
      CLAUDE_PROJECT_DIR: projectDir,
      FAKE_GH_ANSWERS: join(dir, "answers.json"),
      FAKE_GH_LOG: join(dir, "calls.log"),
    },
  });
  const calls = readFileSync(join(dir, "calls.log"), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.trim());
  return {
    code: result.status,
    output:
      result.stdout.trim() === ""
        ? null
        : (JSON.parse(result.stdout) as unknown),
    calls,
  };
}

/** Issue facts as the check's query answers them: open, no label, nothing else. */
function issueData(more: Record<string, unknown> = {}) {
  return {
    repository: {
      issue: {
        state: "OPEN",
        body: "",
        labels: { nodes: [] },
        subIssues: { totalCount: 0 },
        blockedBy: { nodes: [] },
        parent: null,
        ...more,
      },
    },
  };
}

const SPEC_PARENT = {
  number: 737,
  repository: { nameWithOwner: LIBRARY },
  labels: { nodes: [{ name: "spec" }] },
};

/** A Ticket node of the Frontier query: open, no blocker, no assignee. */
function ticketNode(number: number, more: Record<string, unknown> = {}) {
  return {
    number,
    title: `Ticket ${String(number)}`,
    state: "OPEN",
    repository: { nameWithOwner: LIBRARY },
    assignees: { nodes: [] },
    blockedBy: { totalCount: 0, nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...more,
  };
}

/** Spec #737 as the Frontier query answers it: #740 takeable, #741 held by bob, #742 blocked. */
const SPEC_DATA = {
  viewer: { login: "alice" },
  repository: {
    issue: {
      title: "The Spec",
      labels: { nodes: [{ name: "spec" }] },
      subIssues: {
        totalCount: 3,
        nodes: [
          ticketNode(740),
          ticketNode(741, { assignees: { nodes: [{ login: "bob" }] } }),
          ticketNode(742, {
            blockedBy: {
              totalCount: 1,
              nodes: [
                {
                  number: 9,
                  state: "OPEN",
                  repository: { nameWithOwner: LIBRARY },
                },
              ],
            },
          }),
        ],
      },
    },
  },
};

describe("the skill-target script", () => {
  it("stops a typed /implement on a blocked Ticket, naming its blockers and the takeable Tickets of its Spec", () => {
    const result = runHook(typed("/implement 742"), {
      repo: LIBRARY,
      issue: issueData({
        blockedBy: {
          nodes: [
            {
              number: 9,
              state: "OPEN",
              repository: { nameWithOwner: LIBRARY },
            },
            {
              number: 8,
              state: "CLOSED",
              repository: { nameWithOwner: LIBRARY },
            },
          ],
        },
        parent: SPEC_PARENT,
      }),
      spec: SPEC_DATA,
    });

    const reason =
      "#742 is blocked by #9, still open: a Ticket is implemented once its blockers are closed (ADR 0025, .claude/hooks/skill-target.mjs). Takeable now in its Spec #737: #740 Ticket 740. Run /implement on one of them instead, or deliver the blockers first.";
    expect(result).toEqual({
      code: 0,
      output: { decision: "block", reason },
      calls: [
        "repo view --json nameWithOwner --jq .nameWithOwner",
        "api graphql --input -",
        "api graphql --input -",
      ],
    });
  });

  it("denies a Skill call of implement-spec on an unsplit Spec of the Template, named in full, without asking for the clone's repository", () => {
    const result = runHook(skillCall("implement-spec", `${TEMPLATE}#90`), {
      issue: issueData({
        labels: { nodes: [{ name: "spec" }, { name: "needs-split" }] },
      }),
    });

    const reason =
      "phmilk/reforged-ts-template#90 is a Spec with no Ticket yet (needs-split): an unsplit Spec is not worked, whole or in part (ADR 0025, .claude/hooks/skill-target.mjs). Run /split-spec phmilk/reforged-ts-template#90 first.";
    expect(result).toEqual({
      code: 0,
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: reason,
        },
      },
      calls: ["api graphql --input -"],
    });
  });

  it("stops a typed /implement on an unsplit Spec of the clone's repository, named #n", () => {
    const result = runHook(typed("/implement 737"), {
      repo: LIBRARY,
      issue: issueData({
        labels: { nodes: [{ name: "spec" }, { name: "needs-split" }] },
      }),
    });

    expect(result.output).toEqual({
      decision: "block",
      reason:
        "#737 is a Spec with no Ticket yet (needs-split): an unsplit Spec is not worked, whole or in part (ADR 0025, .claude/hooks/skill-target.mjs). Run /split-spec 737 first.",
    });
  });

  it("denies a Skill call of implement on a blocked Ticket too", () => {
    const result = runHook(skillCall("implement", "742"), {
      repo: LIBRARY,
      issue: issueData({
        blockedBy: {
          nodes: [
            {
              number: 9,
              state: "OPEN",
              repository: { nameWithOwner: LIBRARY },
            },
          ],
        },
        parent: SPEC_PARENT,
      }),
      spec: SPEC_DATA,
    });

    expect(result.output).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining(
          "Takeable now in its Spec #737: #740 Ticket 740.",
        ) as unknown,
      },
    });
  });

  it("stops a closed Spec and a closed Ticket on both events, naming who closed them", () => {
    const closed = (more: Record<string, unknown>) => ({
      repo: LIBRARY,
      issue: issueData({
        state: "CLOSED",
        timelineItems: { nodes: [{ actor: { login: "alice" } }] },
        ...more,
      }),
    });
    const spec = closed({ labels: { nodes: [{ name: "spec" }] } });
    const ticket = closed({ parent: SPEC_PARENT });

    expect(runHook(typed("/split-spec 737"), spec).output).toEqual({
      decision: "block",
      reason:
        "#737 is closed, by @alice: there is nothing left to split on it (ADR 0025, .claude/hooks/skill-target.mjs).",
    });
    expect(runHook(skillCall("ship-spec", "737"), spec).output).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
    expect(runHook(typed("/implement 742"), ticket).output).toEqual({
      decision: "block",
      reason:
        "#742 is closed, by @alice: there is nothing left to work on it (ADR 0025, .claude/hooks/skill-target.mjs).",
    });
    expect(runHook(skillCall("implement", "742"), ticket).output).toMatchObject(
      { hookSpecificOutput: { permissionDecision: "deny" } },
    );
  });

  it("stops split-spec on a Spec with Tickets and a Coverage table, on both events", () => {
    const answers = {
      repo: LIBRARY,
      issue: issueData({
        labels: { nodes: [{ name: "spec" }] },
        subIssues: { totalCount: 6 },
        body: "## Problem Statement\n\nText.\n\n## Coverage table\n\n| Item | Ticket |\n",
      }),
    };

    expect(
      runHook(skillCall("split-spec", "737"), answers).output,
    ).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(runHook(typed("/split-spec 737"), answers).output).toMatchObject({
      decision: "block",
    });
  });

  it("lets a takeable Ticket through on both events off the default branch, adding /ship-branch and next-step to the Agent's context", () => {
    const answers = {
      git: { current: "feat/740-a-ticket", default: "master" },
      repo: LIBRARY,
      issue: issueData({ parent: SPEC_PARENT }),
    };

    expect(runHook(typed("/implement #740"), answers)).toMatchObject({
      code: 0,
      output: context("UserPromptSubmit", SHIP_AND_NEXT_STEP),
    });
    expect(runHook(skillCall("implement", "740"), answers)).toMatchObject({
      code: 0,
      output: context("PreToolUse", SHIP_AND_NEXT_STEP),
    });
  });

  it("on the default branch, tells the implement to create its branch from the remote default first", () => {
    const answers = {
      git: { current: "master", default: "master" },
      repo: LIBRARY,
      issue: issueData({ parent: SPEC_PARENT }),
    };

    expect(runHook(typed("/implement 740"), answers).output).toEqual(
      context("UserPromptSubmit", ON_MASTER),
    );
  });

  it("lets /implement-spec through on a split Spec, adding the branch line of the Template's main", () => {
    const result = runHook(skillCall("implement-spec", "737"), {
      git: { current: "main", default: "main" },
      repo: TEMPLATE,
      issue: issueData({
        labels: { nodes: [{ name: "spec" }] },
        subIssues: { totalCount: 3 },
      }),
    });

    expect(result.output).toEqual(
      context(
        "PreToolUse",
        expect.stringMatching(
          /^This session is on the default branch, main: .*origin\/main, .*\/ship-branch.*next-step/,
        ),
      ),
    );
  });

  it("names the branch to create as a condition when git fails", () => {
    const result = runHook(typed("/implement 740"), {
      repo: LIBRARY,
      issue: issueData({ parent: SPEC_PARENT }),
    });

    expect(result.output).toEqual(
      context(
        "UserPromptSubmit",
        expect.stringMatching(
          /^When this session is on the default branch, first create/,
        ),
      ),
    );
  });

  it("lets split-spec through with the next-step line, and ship-spec silently", () => {
    const answers = {
      repo: LIBRARY,
      issue: issueData({
        labels: { nodes: [{ name: "spec" }] },
        subIssues: { totalCount: 3 },
      }),
    };

    expect(runHook(typed("/split-spec 737"), answers).output).toEqual(
      context("UserPromptSubmit", handOver("split-spec")),
    );
    expect(runHook(skillCall("ship-spec", "737"), answers).output).toBeNull();
  });

  it("lets /grill-with-docs and /write-spec through with the next-step line, asking GitHub nothing", () => {
    const answers = { fail: "error connecting to api.github.com" };

    expect(runHook(typed("/grill-with-docs #802"), answers)).toEqual({
      code: 0,
      output: context("UserPromptSubmit", handOver("grill-with-docs")),
      calls: [],
    });
    expect(runHook(skillCall("write-spec"), answers)).toEqual({
      code: 0,
      output: context("PreToolUse", handOver("write-spec")),
      calls: [],
    });
  });

  it("stops a typed Replaced skill offline, with or without an issue reference, asking GitHub nothing", () => {
    const offline = { fail: "error connecting to api.github.com" };
    for (const [prompt, command] of [
      ["/to-spec", "/write-spec"],
      ["/to-tickets 802", "/split-spec 802"],
      ["/to-spec #802", "/write-spec #802"],
    ] as const) {
      expect(runHook(typed(prompt), offline)).toEqual({
        code: 0,
        output: {
          decision: "block",
          reason: expect.stringContaining(`Run ${command} instead.`) as unknown,
        },
        calls: [],
      });
    }
  });

  it("asks GitHub nothing with no issue reference, adding only the skill's line", () => {
    const answers = {
      git: { current: "feat/806-next-steps-main-flow", default: "master" },
      repo: LIBRARY,
    };

    expect(runHook(typed("/implement the plan above"), answers)).toEqual({
      code: 0,
      output: context("UserPromptSubmit", SHIP_AND_NEXT_STEP),
      calls: [],
    });
    expect(runHook(skillCall("implement"), answers)).toEqual({
      code: 0,
      output: context("PreToolUse", SHIP_AND_NEXT_STEP),
      calls: [],
    });
    expect(runHook(skillCall("ship-spec"), answers)).toEqual({
      code: 0,
      output: null,
      calls: [],
    });
  });

  it("stops a typed /implement on a blocked issue outside a Spec, naming pnpm issues:takeable and /ship-issues, the same in the Template, importing nothing of the command", () => {
    const answers = (repo: string) => ({
      repo,
      issue: issueData({
        blockedBy: {
          nodes: [
            {
              number: 1059,
              state: "OPEN",
              repository: { nameWithOwner: LIBRARY },
            },
          ],
        },
      }),
    });

    expect(runHook(typed("/implement 1061"), answers(LIBRARY))).toEqual({
      code: 0,
      output: {
        decision: "block",
        reason: `#1061 is blocked by #1059, still open: a Ticket is implemented once its blockers are closed (ADR 0025, .claude/hooks/skill-target.mjs). ${OUTSIDE_A_SPEC}`,
      },
      calls: [
        "repo view --json nameWithOwner --jq .nameWithOwner",
        "api graphql --input -",
      ],
    });
    expect(
      runHook(
        skillCall("implement", `${TEMPLATE}#131`),
        answers(TEMPLATE),
        templateClone(),
      ),
    ).toEqual({
      code: 0,
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `${TEMPLATE}#131 is blocked by phmilk/reforged-ts#1059, still open: a Ticket is implemented once its blockers are closed (ADR 0025, .claude/hooks/skill-target.mjs). ${OUTSIDE_A_SPEC}`,
        },
      },
      calls: ["api graphql --input -"],
    });
    expect(read(script)).not.toContain("issues-takeable");
  });

  it("lets /ship-issues through with no line, reading no issue, with or without numbers", () => {
    const offline = { fail: "error connecting to api.github.com" };

    for (const input of [
      typed("/ship-issues"),
      typed("/ship-issues 1061 1086"),
      skillCall("ship-issues", `${TEMPLATE}#131`),
    ]) {
      expect(runHook(input, offline)).toEqual({
        code: 0,
        output: null,
        calls: [],
      });
    }
  });

  it("stops /ship-spec and /ship-issues at once and offline in a clone without the library's release package, typed or through the Skill tool", () => {
    const offline = { fail: "error connecting to api.github.com" };
    const clone = templateClone();

    expect(runHook(typed("/ship-issues"), offline, clone)).toEqual({
      code: 0,
      output: { decision: "block", reason: SHIP_ISSUES_LIBRARY_ONLY },
      calls: [],
    });
    expect(runHook(skillCall("ship-issues", "131"), offline, clone)).toEqual({
      code: 0,
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: SHIP_ISSUES_LIBRARY_ONLY,
        },
      },
      calls: [],
    });
    expect(runHook(typed("/ship-spec 90"), offline, clone)).toEqual({
      code: 0,
      output: { decision: "block", reason: SHIP_SPEC_LIBRARY_ONLY },
      calls: [],
    });
    expect(runHook(skillCall("ship-spec"), offline, clone)).toEqual({
      code: 0,
      output: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: SHIP_SPEC_LIBRARY_ONLY,
        },
      },
      calls: [],
    });
  });

  it("lets the skill run with a one-line warning when gh fails, on both events", () => {
    const answers = { fail: "error connecting to api.github.com" };
    const warning = {
      systemMessage:
        "The skill-target check could not read GitHub (error connecting to api.github.com); the skill runs, and the claim check still holds the rule on its pull request.",
    };

    // The skill runs, and still ends with /ship-branch and its next steps.
    const nextStep = expect.stringContaining(
      "ends every implement with /ship-branch",
    ) as unknown;

    expect(runHook(typed("/implement 742"), answers)).toMatchObject({
      code: 0,
      output: {
        ...warning,
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext: nextStep,
        },
      },
    });
    expect(runHook(skillCall("split-spec", "742"), answers)).toEqual({
      code: 0,
      output: { ...warning, ...context("PreToolUse", handOver("split-spec")) },
      calls: expect.any(Array) as unknown,
    });
    expect(runHook(skillCall("implement", "742"), answers)).toMatchObject({
      code: 0,
      output: {
        ...warning,
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: nextStep,
        },
      },
    });
  });
});

interface Settings {
  hooks: Record<
    string,
    | { matcher?: string; hooks: { type: string; command: string }[] }[]
    | undefined
  >;
}

describe("the shared settings", () => {
  const command = 'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/skill-target.mjs"';

  it("run the check on every prompt and on every call of the Skill tool", () => {
    const { hooks } = JSON.parse(read(".claude/settings.json")) as Settings;

    expect(
      (hooks.UserPromptSubmit ?? []).flatMap((entry) =>
        entry.hooks.map((hook) => hook.command),
      ),
    ).toContain(command);
    expect(
      (hooks.PreToolUse ?? [])
        .filter((entry) => entry.matcher === "Skill")
        .flatMap((entry) => entry.hooks.map((hook) => hook.command)),
    ).toContain(command);
  });

  it("are shared with the Template, the hook among them", () => {
    const shared = JSON.parse(read(".claude/shared.json")) as {
      files: string[];
    };

    expect(shared.files).toContain(script);
  });
});
