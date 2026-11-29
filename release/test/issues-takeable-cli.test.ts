import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { repositoryRoot } from "../src/workspace.js";
import { tempDir } from "./support/workspace.js";

const SCRIPT = join(repositoryRoot, "release", "src", "issues-takeable.ts");
const LIBRARY = "phmilk/reforged-ts";
const TEMPLATE = "phmilk/reforged-ts-template";
const USAGE =
  "Usage: node release/src/issues-takeable.ts [<n> | <owner/name>#<n> | <issue URL>]... [--json]\n";

/** An issue of the fake tracker, as the test writes it. */
interface TrackerIssue {
  repository?: string;
  number: number;
  state?: "OPEN" | "CLOSED";
  createdAt?: string;
  labels?: string[];
  assignees?: string[];
  bot?: boolean;
  parent?: { repository: string; number: number; labels: string[] } | null;
  blockers?: { repository: string; number: number; state: string }[];
  body?: string;
  pullRequests?: { repository: string; number: number; base: string }[];
  /** A pull request, not an issue. */
  pullRequest?: boolean;
}

/** An answer of the stub API: a status and a JSON body. */
interface Answer {
  status: number;
  body: unknown;
}

/**
 * A stub of GitHub's GraphQL endpoint on the loopback interface, which the
 * script reaches through `GITHUB_API_URL`: a fake tracker of `tracker`'s
 * issues, read by `viewer`, with `intoNext`'s open pull requests into
 * `next` by repository. `failing` answers an operation, by its name, with
 * its own answer instead. Each request's operation is in `operations`.
 */
let server: Server;
let base = "";
let tracker: TrackerIssue[] = [];
let viewer = "alice";
let intoNext: Record<string, unknown[]> = {};
let failing: Partial<Record<string, Answer>> = {};
let operations: string[] = [];
let authorizations: (string | undefined)[] = [];

/** `issue`'s repository, the library unless said. */
const repositoryOf = (issue: TrackerIssue) => issue.repository ?? LIBRARY;

/** `issue` as GitHub's GraphQL API answers it. */
function issueNode(issue: TrackerIssue): unknown {
  if (issue.pullRequest === true) {
    return { __typename: "PullRequest", number: issue.number };
  }
  const repository = repositoryOf(issue);
  return {
    __typename: "Issue",
    number: issue.number,
    title: `Issue ${String(issue.number)}`,
    state: issue.state ?? "OPEN",
    createdAt:
      issue.createdAt ??
      `2026-11-${String(10 + (issue.number % 20)).padStart(2, "0")}T00:00:00Z`,
    body: issue.body ?? "",
    fullDatabaseId: String(issue.number * 1000 + 7),
    repository: { nameWithOwner: repository },
    author:
      issue.bot === true
        ? { __typename: "Bot", login: "renovate" }
        : { __typename: "User", login: "phmilk" },
    labels: { nodes: (issue.labels ?? []).map((name) => ({ name })) },
    assignees: { nodes: (issue.assignees ?? []).map((login) => ({ login })) },
    parent:
      issue.parent == null
        ? null
        : {
            number: issue.parent.number,
            repository: { nameWithOwner: issue.parent.repository },
            labels: { nodes: issue.parent.labels.map((name) => ({ name })) },
          },
    blockedBy: {
      totalCount: (issue.blockers ?? []).length,
      nodes: (issue.blockers ?? []).map((blocker) => ({
        number: blocker.number,
        state: blocker.state,
        repository: { nameWithOwner: blocker.repository },
      })),
    },
    closedByPullRequestsReferences: {
      nodes: (issue.pullRequests ?? []).map((pullRequest) =>
        pullRequestNode(pullRequest),
      ),
    },
  };
}

/** An open pull request as GitHub answers it. */
function pullRequestNode({
  repository,
  number,
  base: into,
  body,
}: {
  repository: string;
  number: number;
  base: string;
  body?: string;
}): unknown {
  return {
    number,
    state: "OPEN",
    isDraft: false,
    baseRefName: into,
    mergeCommit: null,
    repository: { nameWithOwner: repository },
    ...(body === undefined ? {} : { body }),
  };
}

/** A page of `nodes`, the last one. */
const page = (nodes: unknown[]) => ({
  pageInfo: { hasNextPage: false, endCursor: null },
  nodes,
});

/** The fake tracker's answer to `operation` with `variables`. */
function answerOf(operation: string, variables: Record<string, unknown>) {
  const failed = failing[operation];
  if (failed !== undefined) return failed;
  const repository = `${String(variables.owner)}/${String(variables.name)}`;
  const inRepository = (issue: TrackerIssue) =>
    repositoryOf(issue) === repository &&
    (issue.state ?? "OPEN") === "OPEN" &&
    issue.pullRequest !== true;
  const ok = (data: unknown, errors?: unknown[]): Answer => ({
    status: 200,
    body: errors === undefined ? { data } : { data, errors },
  });
  switch (operation) {
    case "Viewer":
      return ok({ viewer: { login: viewer } });
    case "ReadyIssues":
      return ok({
        repository: {
          issues: page(
            tracker
              .filter(
                (issue) =>
                  inRepository(issue) &&
                  (issue.labels ?? []).includes("ready-for-agent"),
              )
              .map(issueNode),
          ),
        },
      });
    case "AssignedIssues":
      return ok({
        repository: {
          issues: page(
            tracker
              .filter(
                (issue) =>
                  inRepository(issue) &&
                  (issue.assignees ?? []).includes(String(variables.login)),
              )
              .map(issueNode),
          ),
        },
      });
    case "OpenPullRequestsIntoNext":
      return ok({
        repository: { pullRequests: page(intoNext[repository] ?? []) },
      });
    case "Issues": {
      const data: Record<string, unknown> = {};
      const errors: unknown[] = [];
      for (let i = 0; `o${String(i)}` in variables; i += 1) {
        const at = `${String(variables[`o${String(i)}`])}/${String(variables[`n${String(i)}`])}`;
        const number = variables[`k${String(i)}`];
        const found = tracker.find(
          (issue) => repositoryOf(issue) === at && issue.number === number,
        );
        data[`r${String(i)}`] = {
          issueOrPullRequest: found === undefined ? null : issueNode(found),
        };
        if (found === undefined) {
          errors.push({
            type: "NOT_FOUND",
            path: [`r${String(i)}`, "issueOrPullRequest"],
            message: `Could not resolve to an issue or pull request with the number of ${String(number)}.`,
          });
        }
      }
      return ok(data, errors.length === 0 ? undefined : errors);
    }
    default:
      return { status: 404, body: { message: "Not Found" } };
  }
}

beforeAll(async () => {
  server = createServer((request, response) => {
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      text += chunk;
    });
    request.on("end", () => {
      authorizations.push(request.headers.authorization);
      const { query, variables } = (text === "" ? {} : JSON.parse(text)) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      const operation = /^\s*query\s+(\w+)/.exec(query ?? "")?.[1] ?? "";
      operations.push(operation);
      const { status, body } =
        request.method === "POST" && request.url === "/graphql"
          ? answerOf(operation, variables ?? {})
          : { status: 404, body: { message: "Not Found" } };
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The stub API got no port.");
  }
  base = `http://127.0.0.1:${String(address.port)}`;
});

afterAll(
  () =>
    new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    }),
);

beforeEach(() => {
  tracker = [];
  viewer = "alice";
  intoNext = {};
  failing = {};
  operations = [];
  authorizations = [];
});

/**
 * Runs the script as the root script does, `node
 * release/src/issues-takeable.ts <args>`, in a folder outside the
 * repository, with a token in `GH_TOKEN`; resolves with its exit code and
 * its output.
 */
async function run(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {},
) {
  const dir = await tempDir("issues-takeable");
  const overrides: Record<string, string | undefined> = {
    GH_TOKEN: "t0k",
    GITHUB_TOKEN: "",
    GITHUB_API_URL: base,
    ...env,
  };
  // Windows spells it Path: an override drops every spelling of its name.
  const kept = Object.entries(process.env).filter(
    ([name]) =>
      !Object.keys(overrides).some(
        (override) => override.toUpperCase() === name.toUpperCase(),
      ),
  );
  return new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(process.execPath, [SCRIPT, ...args], {
        cwd: dir,
        env: { ...Object.fromEntries(kept), ...overrides },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk;
      });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code) => {
        resolve({ code, stdout, stderr });
      });
    },
  );
}

const READY = ["ready-for-agent"];

/**
 * A tracker with an issue in every list for @alice: #1 takeable, #2 of the
 * Template waiting on it, #3 blocked outside, #4 a tracker error, #5 held
 * with a pull request into `master` and one into `next`, the Ticket #6 of
 * the Spec #100, and the Spec itself, a triage Claim and a closed issue,
 * in no list.
 */
function everyList(): TrackerIssue[] {
  return [
    { number: 1, labels: READY },
    {
      repository: TEMPLATE,
      number: 2,
      labels: READY,
      blockers: [{ repository: LIBRARY, number: 1, state: "OPEN" }],
    },
    {
      number: 3,
      labels: READY,
      blockers: [{ repository: LIBRARY, number: 40, state: "OPEN" }],
    },
    {
      number: 4,
      labels: READY,
      body: "Blocked by: #41\n\n## What happens\n\nBlocked by: #42, in prose.",
    },
    { number: 41 },
    { number: 42, state: "CLOSED" },
    {
      number: 5,
      labels: READY,
      assignees: ["alice"],
      pullRequests: [{ repository: LIBRARY, number: 50, base: "master" }],
    },
    {
      number: 6,
      labels: ["ticket"],
      assignees: ["alice"],
      parent: { repository: LIBRARY, number: 100, labels: ["spec"] },
    },
    { number: 100, labels: ["spec"], assignees: ["alice"] },
    {
      number: 7,
      labels: ["ready-for-agent", "needs-triage"],
      assignees: ["alice"],
    },
    { number: 8, state: "CLOSED", labels: READY },
  ];
}

/** The JSON object `--json` prints for `everyList()`, for @alice. */
const EVERY_LIST = {
  login: "alice",
  takeable: [
    {
      repository: LIBRARY,
      number: 1,
      title: "Issue 1",
      labels: READY,
      assignees: [],
      createdAt: "2026-11-11T00:00:00Z",
    },
  ],
  waiting: [
    {
      repository: TEMPLATE,
      number: 2,
      title: "Issue 2",
      labels: READY,
      assignees: [],
      createdAt: "2026-11-12T00:00:00Z",
      blockedBy: [{ repository: LIBRARY, number: 1 }],
    },
  ],
  held: [
    {
      repository: LIBRARY,
      number: 5,
      title: "Issue 5",
      labels: READY,
      assignees: ["alice"],
      createdAt: "2026-11-15T00:00:00Z",
      pullRequests: [
        { repository: LIBRARY, number: 50 },
        { repository: LIBRARY, number: 51 },
      ],
    },
  ],
  otherClaims: [
    {
      repository: LIBRARY,
      number: 6,
      title: "Issue 6",
      labels: ["ticket"],
      assignees: ["alice"],
      createdAt: "2026-11-16T00:00:00Z",
      spec: { repository: LIBRARY, number: 100 },
    },
  ],
  skipped: [
    {
      repository: LIBRARY,
      number: 3,
      title: "Issue 3",
      reason: "blocked-outside",
      detail:
        "Blocked by #40, open and neither takeable nor waiting in this answer.",
      blockedBy: [{ repository: LIBRARY, number: 40 }],
      command: null,
    },
    {
      repository: LIBRARY,
      number: 4,
      title: "Issue 4",
      reason: "tracker-error",
      detail:
        'Its body\'s "Blocked by" line names #41, open, with no native edge: wire it with the command, then run again.',
      blockedBy: [{ repository: LIBRARY, number: 41 }],
      command: `gh api --method POST repos/${LIBRARY}/issues/4/dependencies/blocked_by -F issue_id=41007`,
    },
  ],
};

describe("issues-takeable", () => {
  it("prints the five lists for the token's login as one JSON object, and exits 0, under node with no install", async () => {
    tracker = everyList();
    intoNext = {
      [LIBRARY]: [
        pullRequestNode({
          repository: LIBRARY,
          number: 51,
          base: "next",
          body: "Closes #5",
        }),
      ],
    };

    const result = await run(["--json"]);

    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.endsWith("}\n")).toBe(true);
    expect(JSON.parse(result.stdout)).toEqual(EVERY_LIST);
    expect(Object.keys(JSON.parse(result.stdout) as object)).toEqual([
      "login",
      "takeable",
      "waiting",
      "held",
      "otherClaims",
      "skipped",
    ]);
    expect(authorizations.every((value) => value === "Bearer t0k")).toBe(true);
  });

  it("prints the lists as text without --json", async () => {
    tracker = everyList();

    const result = await run([]);

    expect(result).toEqual({
      code: 0,
      stdout:
        `Issues outside a Spec of ${LIBRARY} and ${TEMPLATE}, for @alice.\n` +
        "\n" +
        "Takeable now, in the run's order:\n" +
        "- #1 Issue 1\n" +
        "\n" +
        "Waiting on blockers of this run, in the run's order:\n" +
        `- ${TEMPLATE}#2 Issue 2: blocked by #1\n` +
        "\n" +
        "Held by @alice:\n" +
        "- #5 Issue 5: pull request #50\n" +
        "\n" +
        "Other Claims of @alice:\n" +
        "- #6 Issue 6: a Ticket of the Spec #100\n" +
        "\n" +
        "Skipped:\n" +
        "- #3 Issue 3: Blocked by #40, open and neither takeable nor waiting in this answer.\n" +
        `- #4 Issue 4: Its body's "Blocked by" line names #41, open, with no native edge: wire it with the command, then run again. Command: gh api --method POST repos/${LIBRARY}/issues/4/dependencies/blocked_by -F issue_id=41007\n`,
      stderr: "",
    });
  });

  it("says when a list is empty", async () => {
    const result = await run([]);

    expect(result.code).toBe(0);
    expect(result.stdout).toBe(
      `Issues outside a Spec of ${LIBRARY} and ${TEMPLATE}, for @alice.\n` +
        "\n" +
        "Takeable now, in the run's order:\n- none\n" +
        "\n" +
        "Waiting on blockers of this run, in the run's order:\n- none\n" +
        "\n" +
        "Held by @alice:\n- none\n" +
        "\n" +
        "Other Claims of @alice:\n- none\n" +
        "\n" +
        "Skipped:\n- none\n",
    );
  });

  it("reads the issues given, in their order, by number, reference or URL, and skips those that are not takeable", async () => {
    tracker = [
      { number: 1, labels: READY },
      { repository: TEMPLATE, number: 2, labels: READY },
      { number: 3, labels: ["ready-for-human"] },
      { number: 4, labels: READY },
    ];

    const result = await run([
      `https://github.com/${TEMPLATE}/issues/2`,
      "3",
      "--json",
      `${LIBRARY}#1`,
      "#3",
    ]);

    expect(result.code).toBe(0);
    const printed = JSON.parse(result.stdout) as {
      takeable: { repository: string; number: number }[];
      skipped: { number: number; reason: string; detail: string }[];
    };
    expect(
      printed.takeable.map(({ repository, number }) => [repository, number]),
    ).toEqual([
      [TEMPLATE, 2],
      [LIBRARY, 1],
    ]);
    expect(printed.skipped).toEqual([
      {
        repository: LIBRARY,
        number: 3,
        title: "Issue 3",
        reason: "not-takeable",
        detail: "Not takeable: not labelled ready-for-agent.",
        blockedBy: [],
        command: null,
      },
    ]);
    expect(operations).not.toContain("ReadyIssues");
  });

  it("reads a body's blocker of the other Board repository, and a body naming no issue, a pull request or a missing number, as no tracker error", async () => {
    tracker = [
      {
        number: 1,
        labels: READY,
        body: `**Blocked by:** ${TEMPLATE}#9 and \`#10\``,
      },
      { repository: TEMPLATE, number: 9 },
      { number: 10 },
      { number: 2, labels: READY, body: "Blocked by: #11, #999" },
      { number: 11, pullRequest: true },
      {
        number: 3,
        labels: READY,
        body: "```\nBlocked by: #10\n```\nBlocked by: none",
      },
    ];

    const result = await run(["--json"]);

    expect(result.code).toBe(0);
    const printed = JSON.parse(result.stdout) as {
      takeable: { number: number }[];
      skipped: { number: number; reason: string; command: string }[];
    };
    expect(printed.takeable.map(({ number }) => number)).toEqual([2, 3]);
    expect(printed.skipped).toEqual([
      expect.objectContaining({
        number: 1,
        reason: "tracker-error",
        blockedBy: [{ repository: TEMPLATE, number: 9 }],
        command: `gh api --method POST repos/${LIBRARY}/issues/1/dependencies/blocked_by -F issue_id=9007`,
      }),
    ]);
  });

  it.each([
    ["a flag it does not know", ["--all"]],
    ["a reference that is no issue", ["ten"]],
    ["an issue outside the Board repositories", ["someone/else#3"]],
    ["a URL of a pull request", [`https://github.com/${LIBRARY}/pull/3`]],
  ])("exits 2 on %s, with the usage and no request", async (_, args) => {
    const result = await run(args);

    expect(result).toEqual({ code: 2, stdout: "", stderr: USAGE });
    expect(operations).toEqual([]);
  });

  it("exits 1 with nothing on stdout when an issue given does not exist", async () => {
    const result = await run(["7", "--json"]);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "Issues answered: Could not resolve to an issue or pull request with the number of 7.\n",
    });
  });

  it("exits 1 when a number given is a pull request", async () => {
    tracker = [{ number: 7, pullRequest: true }];

    const result = await run(["7"]);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: `${LIBRARY}#7 is a pull request, not an issue.\n`,
    });
  });

  it("exits 1 when GitHub answers an error status", async () => {
    failing = { Viewer: { status: 502, body: { message: "Bad Gateway" } } };

    const result = await run(["--json"]);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "Viewer answered 502 Bad Gateway.\n",
    });
  });

  it("exits 1 when an issue has more blockers than the query read", async () => {
    tracker = [{ number: 1, labels: READY }];
    failing = {
      ReadyIssues: {
        status: 200,
        body: {
          data: {
            repository: {
              issues: page([
                {
                  ...(issueNode({ number: 1, labels: READY }) as object),
                  blockedBy: { totalCount: 51, nodes: [] },
                },
              ]),
            },
          },
        },
      },
    };

    const result = await run(["--json"]);

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: `${LIBRARY}#1 is blocked by 51 issues, more than the 0 read: the query cannot say whether one is open.\n`,
    });
  });
});
