/**
 * An issue's Closing pull requests (GLOSSARY.md), the pull requests of its
 * own repository that close it when they merge: into the default branch
 * (`master`, the Template's `main`), those GitHub links to it by their
 * closing keywords (`closedByPullRequestsReferences`); into the Next branch,
 * where GitHub links none, those whose body's closing keywords name it, read
 * by `closing-keywords.ts` as the claim check and `next-close` read them.
 * The open ones into `next` come from the paginated list of the
 * repository's open pull requests based on it, the merged ones from
 * GitHub's issue search; a repository with no branch `next` has none.
 * `readClosingPullRequests` reads one issue. A reader of many issues at
 * once (the Claim board, `spec:frontier`) reads GitHub's links in its own
 * query, with `PULL_REQUEST_FIELDS`, and each repository's open pull
 * requests into `next` once (`readOpenPullRequestsIntoNext`), then answers
 * each issue its open ones with `openClosingPullRequests`, by the same rule.
 *
 * Its command, `pnpm closing-pull-requests <owner/name>#<n> [--json]`,
 * prints an issue's open and merged ones; with `--json` as one JSON object,
 * `answerJson`, the shape `ship-spec`'s `template-tickets.md` reads, so a
 * change to it changes that file in the same pull request.
 *
 * Self-contained on purpose, as `spec-frontier.ts` and the claim check
 * are: Node built-ins, the self-contained `closing-keywords.ts`, and
 * erasable syntax only, so that Node runs it from a checkout with no
 * install and no build: `node release/src/closing-pull-requests.ts`. Its
 * readers of a GraphQL answer (`isRecord`, `at`, `nodesOf`),
 * `errorMessage`, the GraphQL call, the token and the "started directly"
 * test are copied from `spec-frontier.ts`. It only reads.
 */
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import {
  closingReferences,
  type IssueRef,
  NEXT_BRANCH,
} from "./closing-keywords.ts";

export type { IssueRef } from "./closing-keywords.ts";

/** A Closing pull request of an issue, as the module answers it. */
export interface ClosingPullRequest {
  /** `owner/name`: the issue's own repository. */
  repository: string;
  number: number;
  /** The branch it merges into: the default branch or `next`. */
  base: string;
  state: "open" | "merged";
  /** Whether it is a draft. */
  draft: boolean;
  /** Its merge commit when merged, else `null`. */
  mergeCommit: string | null;
}

/** Which Closing pull requests to read: the open ones, and the merged ones when `merged`. */
export interface ReadOptions {
  merged?: boolean;
}

/** A GitHub API answer: its status and its parsed JSON body. */
export interface ApiResponse {
  status: number;
  body: unknown;
}

/**
 * One request to the GitHub API, a `POST` of a GraphQL document to
 * `/graphql` under the API root; the release scripts' `GitHubApi` is one.
 */
export type Api = (request: {
  method: "POST";
  endpoint: string;
  body: unknown;
}) => Promise<ApiResponse>;

/** An answer the module cannot read, or an error GitHub answered. */
export class ClosingPullRequestsError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ClosingPullRequestsError";
  }
}

/** Whether a parsed JSON value is an object (not an array, not `null`). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The value at `keys` under `value`, descending through objects; `undefined` off the path. */
function at(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** The `nodes` of a GraphQL connection, or none. */
function nodesOf(connection: unknown): unknown[] {
  const nodes = at(connection, "nodes");
  return Array.isArray(nodes) ? (nodes as unknown[]) : [];
}

/** `ref` in full, `owner/name#n`. */
function fullRef(ref: IssueRef): string {
  return `${ref.repository}#${String(ref.number)}`;
}

/** The name of a document's operation (`query Linked(...)` gives `Linked`). */
function operationName(query: string): string {
  return /^\s*query\s+(\w+)/.exec(query)?.[1] ?? "The query";
}

/** The `data` of the GraphQL document `query`; GitHub answers errors with a 200 too. */
async function graphql(
  api: Api,
  query: string,
  variables: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  const operation = operationName(query);
  const { status, body } = await api({
    method: "POST",
    endpoint: "/graphql",
    body: { query, variables },
  });
  if (status !== 200 || !isRecord(body)) {
    throw new ClosingPullRequestsError(
      `${operation} answered ${
        isRecord(body) && typeof body.message === "string"
          ? `${String(status)} ${body.message}`
          : String(status)
      }.`,
    );
  }
  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const messages = (body.errors as unknown[]).map((error) =>
      isRecord(error) && typeof error.message === "string"
        ? error.message
        : JSON.stringify(error),
    );
    throw new ClosingPullRequestsError(
      `${operation} answered: ${messages.join("; ")}`,
    );
  }
  if (!isRecord(body.data)) {
    throw new ClosingPullRequestsError(`${operation} answered no data.`);
  }
  return body.data;
}

/**
 * The fields of a pull request node every query reads: a reader that reads
 * `closedByPullRequestsReferences` in its own query reads them for
 * `openClosingPullRequests`.
 */
export const PULL_REQUEST_FIELDS =
  "number state isDraft baseRefName mergeCommit { oid } repository { nameWithOwner }";

/** More pull requests than GitHub links to one issue: the query reads them in one page. */
const LINKED_PAGE = 50;

/**
 * The pull requests GitHub links to issue `$number` of `$owner/$name`, and
 * its branch `next`, `null` when it has none.
 * `includeClosedPrs: false` still answers merged ones.
 */
const LINKED_QUERY = `query ClosingPullRequests($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: "refs/heads/${NEXT_BRANCH}") { name }
    issue(number: $number) {
      closedByPullRequestsReferences(first: ${String(LINKED_PAGE)}, includeClosedPrs: false) {
        totalCount
        nodes { ${PULL_REQUEST_FIELDS} }
      }
    }
  }
}`;

/**
 * A pull request node, or `undefined` when it is closed unmerged; an error
 * naming `readFor`, the issue or the repository read, when it cannot be
 * read.
 */
function pullRequestOf(
  node: unknown,
  readFor: string,
): ClosingPullRequest | undefined {
  const repository = at(node, "repository", "nameWithOwner");
  const number = at(node, "number");
  const state = at(node, "state");
  const base = at(node, "baseRefName");
  if (
    typeof repository !== "string" ||
    typeof number !== "number" ||
    typeof base !== "string" ||
    (state !== "OPEN" && state !== "MERGED" && state !== "CLOSED")
  ) {
    throw new ClosingPullRequestsError(
      `GitHub answered a pull request of ${readFor} without a number, a state, a base and a repository.`,
    );
  }
  if (state === "CLOSED") return undefined;
  const oid = at(node, "mergeCommit", "oid");
  return {
    repository,
    number,
    base,
    state: state === "OPEN" ? "open" : "merged",
    draft: at(node, "isDraft") === true,
    mergeCommit: state === "MERGED" && typeof oid === "string" ? oid : null,
  };
}

/** `owner` and `name` of `repository`, `owner/name`. */
function ownerAndName(repository: string): { owner: string; name: string } {
  const slash = repository.indexOf("/");
  return {
    owner: repository.slice(0, slash),
    name: repository.slice(slash + 1),
  };
}

/** The pull requests one page of a list reads, GitHub's largest. */
const PULLS_PAGE = 100;

/** More pages than a list of pull requests fills: a guard against a cursor that never ends. */
const MAX_PAGES = 50;

/** The open pull requests of `$owner/$name` into `next`, a page at a time. */
const OPEN_INTO_NEXT_QUERY = `query OpenPullRequestsIntoNext($owner: String!, $name: String!, $first: Int!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(baseRefName: "${NEXT_BRANCH}", states: OPEN, first: $first, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { ${PULL_REQUEST_FIELDS} body }
    }
  }
}`;

/** The pull requests GitHub's issue search answers to `$query`, a page at a time. */
const MERGED_INTO_NEXT_QUERY = `query MergedPullRequestsIntoNext($query: String!, $first: Int!, $cursor: String) {
  search(query: $query, type: ISSUE, first: $first, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${PULL_REQUEST_FIELDS} body } }
  }
}`;

/**
 * Every node of the connection at `path` of the answers to `query`, read
 * page after page with `$first` and `$cursor`.
 */
async function readPages(
  api: Api,
  query: string,
  variables: Readonly<Record<string, unknown>>,
  path: readonly string[],
): Promise<unknown[]> {
  const nodes: unknown[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < MAX_PAGES; pages += 1) {
    const data = await graphql(api, query, {
      ...variables,
      first: PULLS_PAGE,
      cursor,
    });
    const connection = at(data, ...path);
    nodes.push(...nodesOf(connection));
    const next = at(connection, "pageInfo", "endCursor");
    if (
      at(connection, "pageInfo", "hasNextPage") !== true ||
      typeof next !== "string"
    ) {
      return nodes;
    }
    cursor = next;
  }
  throw new ClosingPullRequestsError(
    `${operationName(query)} answered more than ${String(MAX_PAGES)} pages.`,
  );
}

/** Whether two repositories, `owner/name`, are one: GitHub reads them in any case. */
function sameRepository(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * A pull request into `next` and the issues its body's closing keywords
 * name, read by `closing-keywords.ts`.
 */
export interface PullRequestIntoNext {
  /** The pull request, as a Closing pull request of the issues it closes. */
  pullRequest: ClosingPullRequest;
  /** What it closes when it merges, in any repository its keywords name. */
  closes: readonly IssueRef[];
}

/**
 * The pull request of `node` into `next` and what its body closes, or
 * `undefined` when it is closed unmerged; `readFor` as for `pullRequestOf`.
 */
function pullRequestIntoNextOf(
  node: unknown,
  readFor: string,
): PullRequestIntoNext | undefined {
  const pullRequest = pullRequestOf(node, readFor);
  if (pullRequest === undefined) return undefined;
  const body = at(node, "body");
  return {
    pullRequest,
    closes: closingReferences(
      typeof body === "string" ? body : "",
      pullRequest.repository,
    ),
  };
}

/** The nodes of `nodes` as `PullRequestIntoNext`s, the closed ones left out. */
function pullRequestsIntoNextOf(
  nodes: readonly unknown[],
  readFor: string,
): PullRequestIntoNext[] {
  return nodes.flatMap((node) => {
    const read = pullRequestIntoNextOf(node, readFor);
    return read === undefined ? [] : [read];
  });
}

/**
 * The open pull requests into `next` of one repository with what their
 * bodies close, read once by `readOpenPullRequestsIntoNext` for every issue
 * of that repository a reader answers with `openClosingPullRequests`.
 */
export interface OpenPullRequestsIntoNext {
  /** `owner/name`. */
  repository: string;
  pullRequests: readonly PullRequestIntoNext[];
}

/** The nodes of every open pull request of `repository` into `next`, every page, with its body. */
async function readOpenNodesIntoNext(
  api: Api,
  repository: string,
): Promise<unknown[]> {
  return readPages(api, OPEN_INTO_NEXT_QUERY, ownerAndName(repository), [
    "repository",
    "pullRequests",
  ]);
}

/**
 * The open pull requests into `next` of each of `repositories`
 * (`owner/name`) through `api`, from the paginated list of each one's open
 * pull requests based on it: read once per repository, for
 * `openClosingPullRequests` to answer each of its issues. A repository
 * with no branch `next` has none, since GitHub closes the pull requests
 * into a branch it deletes.
 */
export async function readOpenPullRequestsIntoNext(
  api: Api,
  repositories: readonly string[],
): Promise<OpenPullRequestsIntoNext[]> {
  const read: OpenPullRequestsIntoNext[] = [];
  for (const repository of repositories) {
    read.push({
      repository,
      pullRequests: pullRequestsIntoNextOf(
        await readOpenNodesIntoNext(api, repository),
        repository,
      ),
    });
  }
  return read;
}

/**
 * The Closing pull requests of `issue` among `linked`, the nodes GitHub
 * links to it (read with `PULL_REQUEST_FIELDS`), and `intoNext`, the pull
 * requests into `next` that may close it: those of its own repository
 * only, open (and merged with `merged`), once each, ordered by number;
 * one into `next` is kept when its closing keywords name the issue.
 */
function closingPullRequestsOf(
  issue: IssueRef,
  linked: readonly unknown[],
  intoNext: readonly PullRequestIntoNext[],
  merged: boolean,
): ClosingPullRequest[] {
  /** Whether `pullRequest` is of the issue's repository and in a state asked. */
  const inScope = (pullRequest: ClosingPullRequest) =>
    sameRepository(pullRequest.repository, issue.repository) &&
    (pullRequest.state === "open" || merged);
  const found = new Map<number, ClosingPullRequest>();
  for (const node of linked) {
    const pullRequest = pullRequestOf(node, fullRef(issue));
    if (pullRequest !== undefined && inScope(pullRequest)) {
      found.set(pullRequest.number, pullRequest);
    }
  }
  for (const { pullRequest, closes } of intoNext) {
    if (
      inScope(pullRequest) &&
      pullRequest.base === NEXT_BRANCH &&
      closes.some(
        (ref) =>
          sameRepository(ref.repository, issue.repository) &&
          ref.number === issue.number,
      )
    ) {
      found.set(pullRequest.number, pullRequest);
    }
  }
  return [...found.values()].sort((a, b) => a.number - b.number);
}

/**
 * The open Closing pull requests of `issue`, for a reader that reads many
 * issues at once (the Claim board, `spec:frontier`): `linked` are the
 * nodes of its `closedByPullRequestsReferences`, read in the reader's own
 * query with `PULL_REQUEST_FIELDS`, and `intoNext` the open pull requests
 * into `next` the reader read with `readOpenPullRequestsIntoNext`, those of
 * the issue's repository counting. The rule is `readClosingPullRequests`'s:
 * of its own repository only, once each, ordered by number.
 */
export function openClosingPullRequests(
  issue: IssueRef,
  linked: readonly unknown[],
  intoNext: readonly OpenPullRequestsIntoNext[],
): ClosingPullRequest[] {
  return closingPullRequestsOf(
    issue,
    linked,
    intoNext
      .filter(({ repository }) => sameRepository(repository, issue.repository))
      .flatMap(({ pullRequests }) => pullRequests),
    false,
  );
}

/**
 * The pull requests into `next` that may close `issue`, with their bodies:
 * the open ones of its repository, and the merged ones its number finds in
 * GitHub's issue search with `merged`; none when `hasNext` is false, the
 * repository having no branch `next`.
 */
async function readNodesIntoNext(
  api: Api,
  issue: IssueRef,
  hasNext: boolean,
  merged: boolean,
): Promise<unknown[]> {
  if (!hasNext) return [];
  const open = await readOpenNodesIntoNext(api, issue.repository);
  if (!merged) return open;
  const found = await readPages(
    api,
    MERGED_INTO_NEXT_QUERY,
    {
      query: `repo:${issue.repository} is:pr is:merged base:${NEXT_BRANCH} ${String(issue.number)} in:body`,
    },
    ["search"],
  );
  return [...open, ...found];
}

/**
 * The Closing pull requests of `issue` through `api`: the open ones, and
 * the merged ones too with `merged`; those of its own repository only,
 * once each, ordered by number. Into the default branch, those GitHub
 * links to it; into `next`, when the repository has that branch, those
 * whose body's closing keywords name it: the open ones from the list of
 * the repository's open pull requests into `next`, the merged ones from
 * GitHub's issue search.
 */
export async function readClosingPullRequests(
  api: Api,
  issue: IssueRef,
  { merged = false }: ReadOptions = {},
): Promise<ClosingPullRequest[]> {
  const data = await graphql(api, LINKED_QUERY, {
    ...ownerAndName(issue.repository),
    number: issue.number,
  });
  const linked = at(
    data,
    "repository",
    "issue",
    "closedByPullRequestsReferences",
  );
  const linkedNodes = nodesOf(linked);
  const total = at(linked, "totalCount");
  if (typeof total !== "number" || total > linkedNodes.length) {
    throw new ClosingPullRequestsError(
      `${fullRef(issue)} has ${String(total)} linked pull requests, more than the ${String(linkedNodes.length)} read.`,
    );
  }
  const intoNext = pullRequestsIntoNextOf(
    await readNodesIntoNext(
      api,
      issue,
      isRecord(at(data, "repository", "ref")),
      merged,
    ),
    fullRef(issue),
  );
  return closingPullRequestsOf(issue, linkedNodes, intoNext, merged);
}

// The command.

const USAGE =
  "Usage: node release/src/closing-pull-requests.ts <owner/name>#<n> [--json]\n";

/**
 * The answer of the command, as it prints it with `--json`: the issue and
 * its open and merged Closing pull requests. A contract with `ship-spec`'s
 * `template-tickets.md`: a change to its shape changes that file in the
 * same pull request.
 */
export interface AnswerJson {
  issue: IssueRef;
  pullRequests: ClosingPullRequest[];
}

/** The answer on `issue` as its JSON form, `AnswerJson`. */
export function answerJson(
  issue: IssueRef,
  pullRequests: readonly ClosingPullRequest[],
): AnswerJson {
  return {
    issue: { repository: issue.repository, number: issue.number },
    pullRequests: pullRequests.map((pullRequest) => ({ ...pullRequest })),
  };
}

/** The answer on `issue`, as the command prints it without `--json`. */
export function renderAnswer(
  issue: IssueRef,
  pullRequests: readonly ClosingPullRequest[],
): string {
  const lines = pullRequests.map((pullRequest) => {
    const state =
      pullRequest.state === "merged"
        ? `merged as ${pullRequest.mergeCommit ?? "an unknown commit"}`
        : pullRequest.draft
          ? "open, a draft"
          : "open";
    return `- #${String(pullRequest.number)} into ${pullRequest.base}, ${state}\n`;
  });
  return (
    `Closing pull requests of ${fullRef(issue)}, open and merged:\n` +
    (lines.length === 0 ? "- none\n" : lines.join(""))
  );
}

/**
 * The message of a caught error, or the thrown value as text, followed by
 * the chain of its causes: Node's `fetch` throws a bare "fetch failed" and
 * keeps the reason (`ECONNREFUSED`, a certificate error, ...) in `cause`.
 */
function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const causes: string[] = [];
  let cause: unknown = error.cause;
  while (cause !== undefined && causes.length < 5) {
    if (cause instanceof Error) {
      const code =
        "code" in cause && typeof cause.code === "string" ? cause.code : "";
      causes.push(
        code !== "" && !cause.message.includes(code)
          ? `${code}: ${cause.message}`
          : cause.message,
      );
      cause = cause.cause;
    } else {
      causes.push(typeof cause === "string" ? cause : JSON.stringify(cause));
      break;
    }
  }
  return causes.length === 0
    ? error.message
    : `${error.message} (${causes.join("; ")})`;
}

/** How long one call to GitHub or to `gh` may take. */
const TIMEOUT_MS = 30_000;

/**
 * The GitHub API at `base` as the holder of `token`, over `fetcher`: what
 * the command reads with, and `spec:frontier` too.
 */
export function gitHubApi(
  base: string,
  token: string,
  fetcher: typeof fetch,
): Api {
  return async ({ method, endpoint, body }) => {
    const response = await fetcher(`${base}${endpoint}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "reforged-ts-closing-pull-requests",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    return { status: response.status, body: parsed };
  };
}

export interface Output {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export const PROCESS_OUTPUT: Output = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

export interface Context {
  env: Readonly<Record<string, string | undefined>>;
  fetcher: typeof fetch;
}

/** The variable's value when set and not empty. */
function variable(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
): string | undefined {
  const value = env[name];
  return value === undefined || value === "" ? undefined : value;
}

/**
 * The token, as `gh` picks it: `GH_TOKEN`, else `GITHUB_TOKEN`, else the
 * one of the `gh` login.
 */
async function tokenOf(context: Context): Promise<string> {
  const fromEnv =
    variable(context.env, "GH_TOKEN") ?? variable(context.env, "GITHUB_TOKEN");
  if (fromEnv !== undefined) return fromEnv;
  const what =
    "gh auth token (the token of the gh login, since GH_TOKEN and GITHUB_TOKEN are not set)";
  try {
    const token = (
      await promisify(execFile)("gh", ["auth", "token"], {
        encoding: "utf8",
        timeout: TIMEOUT_MS,
      })
    ).stdout.trim();
    if (token === "") throw new Error("it printed no token; run gh auth login");
    return token;
  } catch (error) {
    // execFile's message repeats the command line; its stderr says why.
    const reason =
      isRecord(error) && error.code === "ENOENT"
        ? "gh is not installed (https://cli.github.com)"
        : isRecord(error) &&
            typeof error.stderr === "string" &&
            error.stderr.trim() !== ""
          ? error.stderr.trim()
          : errorMessage(error).trim();
    throw new ClosingPullRequestsError(`${what} failed: ${reason}`);
  }
}

/** The flag that prints the answer as JSON, anywhere among the arguments. */
const JSON_FLAG = "--json";

/**
 * The issue and whether `--json` is among `args`, or `null` when they are
 * no usage: any other flag is none.
 */
function argumentsOf(
  args: readonly string[],
): { issue: IssueRef; json: boolean } | null {
  const positional = args.filter((arg) => arg !== JSON_FLAG);
  const match =
    positional.length === 1
      ? /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/.exec(positional[0] ?? "")
      : null;
  if (match === null) return null;
  return {
    issue: { repository: match[1], number: Number(match[2]) },
    json: positional.length < args.length,
  };
}

/**
 * Prints the open and merged Closing pull requests of issue `args[0]`
 * (`owner/name#n`), read with the token `GH_TOKEN`, else `GITHUB_TOKEN`,
 * else `gh auth token`, through the API at `GITHUB_API_URL`. With
 * `--json` among `args`, it prints `answerJson`'s object and a final
 * newline in place of the text; errors stay text on stderr, and stdout
 * holds nothing then. Exit codes: 0 an answer, 1 a state it cannot read,
 * 2 usage.
 */
export async function main(
  args: readonly string[],
  output: Output,
  context: Context = { env: process.env, fetcher: fetch },
): Promise<number> {
  const target = argumentsOf(args);
  if (target === null) {
    output.stderr(USAGE);
    return 2;
  }
  try {
    const api = gitHubApi(
      (
        variable(context.env, "GITHUB_API_URL") ?? "https://api.github.com"
      ).replace(/\/+$/, ""),
      await tokenOf(context),
      context.fetcher,
    );
    const pullRequests = await readClosingPullRequests(api, target.issue, {
      merged: true,
    });
    output.stdout(
      target.json
        ? `${JSON.stringify(answerJson(target.issue, pullRequests), null, 2)}\n`
        : renderAnswer(target.issue, pullRequests),
    );
    return 0;
  } catch (error) {
    output.stderr(`${errorMessage(error)}\n`);
    return 1;
  }
}

/** Whether the module at `moduleUrl` is the script Node was started with. */
function invokedDirectly(moduleUrl: string): boolean {
  const script = process.argv.at(1);
  return (
    script !== undefined && pathToFileURL(resolve(script)).href === moduleUrl
  );
}

if (invokedDirectly(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), PROCESS_OUTPUT);
}
