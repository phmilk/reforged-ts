/**
 * The takeable query, `pnpm issues:takeable [<issue>...] [--json]`: which
 * issues outside a Spec of both Board repositories the caller's login may
 * take now, which wait only on blockers of the same run, which it holds,
 * which other Claims it holds, and which were skipped and why (#1113,
 * "`pnpm issues:takeable`"). `ship-issues`, `next-step` and the hooks read
 * it with `--json`, so that they read one rule. `takeableQuery` is pure:
 * what was read of the tracker in, the five lists out. `main` reads the
 * tracker through the GitHub GraphQL API as the token's login (the `gh`
 * login's unless the environment sets one) and prints them: as text for a
 * human, or with `--json` as one JSON object, `AnswerJson`, a contract: a
 * change to its shape changes `ship-issues` and `next-step` in the same
 * pull request.
 *
 * The rule:
 *
 * - **Takeable**: open, unassigned, labelled `ready-for-agent`, without
 *   `spec` or `ticket`, with no parent, no open native blocker, not opened
 *   by a bot and with no `wayfinder:*` label.
 * - **Waiting**: takeable but for open native blockers, each of them
 *   takeable or waiting in the same answer.
 * - **Held**: open, outside a Spec (no parent, no `spec`, no `ticket`),
 *   assigned to the login, with its open Closing pull requests, read
 *   through `closing-pull-requests.ts`, into `next` too.
 * - **Other Claims**: every other open issue assigned to the login, but a
 *   Spec, a Ticket naming its Spec.
 * - **A triage Claim**, an issue assigned while it carries `needs-triage`
 *   or `needs-info` (#1106), is in no list.
 * - **Skipped**: of the issues given, each that is neither takeable nor
 *   waiting; with none given, each `ready-for-agent` issue outside a Spec
 *   that fails the rule. A **tracker error** is one whose body's "Blocked
 *   by" line names an open issue with no native edge: skipped, with the
 *   `gh api` command that wires the edge. An issue is in one list at most.
 *
 * Self-contained on purpose, as `spec-frontier.ts` is: Node built-ins and
 * erasable syntax only, so that Node runs it from a checkout with no
 * install and no build: `node release/src/issues-takeable.ts`. Of the other
 * release scripts it imports, by their `.ts` names, only those
 * self-contained the same way: `spec-frontier.ts`, `closing-pull-requests.ts`
 * and `issue-markdown.ts`. Its readers of a GraphQL answer, `errorMessage`,
 * the GraphQL call, the token and the "started directly" test are copied
 * from them. It only reads.
 */
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import {
  type Api,
  gitHubApi,
  openClosingPullRequests,
  PULL_REQUEST_FIELDS,
  readOpenPullRequestsIntoNext,
} from "./closing-pull-requests.ts";
import { isFence, linesOf } from "./issue-markdown.ts";
import { BOARD_REPOSITORIES, SPEC_LABEL } from "./spec-frontier.ts";

/** An issue or a pull request, in any repository. */
export interface IssueRef {
  /** `owner/name`. */
  repository: string;
  number: number;
}

/** An issue a native "blocked by" edge names, as the query read it. */
export interface Blocker extends IssueRef {
  state: "OPEN" | "CLOSED";
}

/** An issue a "Blocked by" line of a body names, as the query read it. */
export interface BodyBlocker extends Blocker {
  /** Its database id, the `issue_id` a native edge is wired with. */
  databaseId: string;
}

/** An issue of a Board repository, as the query read it. */
export interface FetchedIssue extends IssueRef {
  title: string;
  state: "OPEN" | "CLOSED";
  /** When it was opened, as GitHub's ISO 8601 timestamp. */
  createdAt: string;
  labels: readonly string[];
  /** The logins assigned to it, in GitHub's order. */
  assignees: readonly string[];
  /** Whether a bot opened it. */
  bot: boolean;
  /** Its parent issue, with whether that one is labelled `spec`; `null` without one. */
  parent: (IssueRef & { spec: boolean }) | null;
  /** The issues its native "blocked by" edges name, open or closed. */
  blockers: readonly Blocker[];
  /** The issues a "Blocked by" line of its body names. */
  bodyBlockers: readonly BodyBlocker[];
  /** Its open Closing pull requests, into the default branch or into `next`. */
  pullRequests: readonly IssueRef[];
}

/** What `main` read of the tracker, for `takeableQuery`. */
export interface TrackerRead {
  /** The token's login. */
  login: string;
  /** The issues given, in their order, or `null` when none was. */
  given: readonly IssueRef[] | null;
  /**
   * The issues read: the given ones, or every open `ready-for-agent` one of
   * the Board repositories; and every open one assigned to the login.
   */
  issues: readonly FetchedIssue[];
}

/** An issue of a list, as `--json` prints it. */
export interface IssueJson extends IssueRef {
  title: string;
  labels: string[];
  assignees: string[];
  createdAt: string;
}

/** The answer of the query, as `--json` prints it: a contract. */
export interface AnswerJson {
  login: string;
  takeable: IssueJson[];
  waiting: (IssueJson & { blockedBy: IssueRef[] })[];
  held: (IssueJson & { pullRequests: IssueRef[] })[];
  otherClaims: (IssueJson & { spec: IssueRef | null })[];
  skipped: SkippedJson[];
}

/** An issue the run does not take, as `--json` prints it. */
export interface SkippedJson extends IssueRef {
  title: string;
  reason: "not-takeable" | "blocked-outside" | "tracker-error";
  detail: string;
  blockedBy: IssueRef[];
  command: string | null;
}

/** `issue` as a list holds it. */
function issueJson(issue: FetchedIssue): IssueJson {
  return {
    repository: issue.repository,
    number: issue.number,
    title: issue.title,
    labels: [...issue.labels],
    assignees: [...issue.assignees],
    createdAt: issue.createdAt,
  };
}

/** The label of an issue an Agent may take (`docs/agents/triage-labels.md`). */
export const READY_LABEL = "ready-for-agent";

/** The label of a Ticket, as `split-spec` sets it. */
export const TICKET_LABEL = "ticket";

/** The prefix of the labels of the wayfinder maps and their tickets. */
const WAYFINDER_PREFIX = "wayfinder:";

/** The labels of an issue in triage: assigned, it is a triage Claim. */
export const TRIAGE_LABELS: readonly string[] = ["needs-triage", "needs-info"];

/** Whether two repositories, `owner/name`, are one: GitHub reads them in any case. */
function sameRepository(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Whether two logins are one: GitHub reads them in any case. */
function sameLogin(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Whether `issue` is assigned to `login`, among others or alone. */
function assignedTo(
  issue: { assignees: readonly string[] },
  login: string,
): boolean {
  return issue.assignees.some((assignee) => sameLogin(assignee, login));
}

/** `ref`'s key, a repository's owner and name in any case. */
function keyOf(ref: IssueRef): string {
  return `${ref.repository.toLowerCase()}#${String(ref.number)}`;
}

/** `ref` in full, `owner/name#n`. */
function fullRef(ref: IssueRef): string {
  return `${ref.repository}#${String(ref.number)}`;
}

/** `ref` as written from repository `home`: `#n` there, else in full. */
function displayRef(home: string, ref: IssueRef): string {
  return sameRepository(ref.repository, home)
    ? `#${String(ref.number)}`
    : fullRef(ref);
}

/**
 * The issues among `named`, those a body's "Blocked by" lines name, that no
 * native edge of `blockers` names, in their order.
 */
function unwired<T extends IssueRef>(
  blockers: readonly IssueRef[],
  named: readonly T[],
): T[] {
  const wired = new Set(blockers.map(keyOf));
  return named.filter((ref) => !wired.has(keyOf(ref)));
}

/** `items` as a sentence's list: `a`, `a and b`, `a, b and c`. */
function andList(items: readonly string[]): string {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}

/** Whether `issue` is outside a Spec: no parent, no `spec`, no `ticket`. */
function outsideSpec(issue: FetchedIssue): boolean {
  return (
    issue.parent === null &&
    !issue.labels.includes(SPEC_LABEL) &&
    !issue.labels.includes(TICKET_LABEL)
  );
}

/**
 * Why `issue` fails the rule, its blockers aside, each as a phrase: none
 * when it is open, unassigned, labelled `ready-for-agent`, without `spec`
 * or `ticket`, with no parent, not opened by a bot and with no
 * `wayfinder:*` label.
 */
function failuresOf(issue: FetchedIssue): string[] {
  const failures: string[] = [];
  if (issue.state !== "OPEN") failures.push("closed");
  if (!issue.labels.includes(READY_LABEL)) {
    failures.push(`not labelled ${READY_LABEL}`);
  }
  if (issue.labels.includes(SPEC_LABEL)) failures.push("a Spec");
  if (issue.labels.includes(TICKET_LABEL)) failures.push("a Ticket");
  if (issue.parent !== null) {
    failures.push(
      `a sub-issue of ${displayRef(issue.repository, issue.parent)}`,
    );
  }
  if (issue.assignees.length > 0) {
    failures.push(
      `assigned to ${andList(issue.assignees.map((login) => `@${login}`))}`,
    );
  }
  if (issue.bot) failures.push("opened by a bot");
  for (const label of issue.labels) {
    if (label.startsWith(WAYFINDER_PREFIX)) failures.push(`labelled ${label}`);
  }
  return failures;
}

/** Oldest `createdAt` first; a tie by repository, then number. */
function byAge(a: FetchedIssue, b: FetchedIssue): number {
  return (
    (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0) ||
    (a.repository < b.repository ? -1 : a.repository > b.repository ? 1 : 0) ||
    a.number - b.number
  );
}

/** Whether `issue` is open and of a Board repository. */
function openOnBoard(issue: FetchedIssue): boolean {
  return (
    issue.state === "OPEN" &&
    BOARD_REPOSITORIES.some((repository) =>
      sameRepository(repository, issue.repository),
    )
  );
}

/**
 * Whether `issue` is a triage Claim: assigned while it carries
 * `needs-triage` or `needs-info` (#1106).
 */
function triageClaim(issue: FetchedIssue): boolean {
  return (
    issue.assignees.length > 0 &&
    issue.labels.some((label) => TRIAGE_LABELS.includes(label))
  );
}

/**
 * The open issues of the Board repositories assigned to `login` but a
 * triage Claim and a Spec, on which an assignee claims nothing; oldest
 * first.
 */
function claimsOf(read: TrackerRead): FetchedIssue[] {
  return uniqueIssues(read)
    .filter(
      (issue) =>
        openOnBoard(issue) &&
        assignedTo(issue, read.login) &&
        !triageClaim(issue) &&
        !issue.labels.includes(SPEC_LABEL),
    )
    .sort(byAge);
}

/** The issues `main` read, once each. */
function uniqueIssues(read: TrackerRead): FetchedIssue[] {
  return [
    ...new Map(read.issues.map((issue) => [keyOf(issue), issue])).values(),
  ];
}

/**
 * The issues the answer is about, in the order the run reads them: the
 * given ones in their order, once each, or every open `ready-for-agent`
 * issue of the Board repositories, oldest first; a triage Claim and a
 * Claim of the login are in neither, since they are in no list or in
 * their own.
 */
function candidatesOf(
  read: TrackerRead,
  claims: readonly FetchedIssue[],
): FetchedIssue[] {
  const claimed = new Set(claims.map(keyOf));
  const kept = (issue: FetchedIssue) =>
    !triageClaim(issue) && !claimed.has(keyOf(issue));
  if (read.given !== null) {
    const byKey = new Map(read.issues.map((issue) => [keyOf(issue), issue]));
    return [...new Set(read.given.map(keyOf))].flatMap((key) => {
      const found = byKey.get(key);
      return found !== undefined && kept(found) ? [found] : [];
    });
  }
  return uniqueIssues(read)
    .filter(
      (issue) =>
        openOnBoard(issue) && issue.labels.includes(READY_LABEL) && kept(issue),
    )
    .sort(byAge);
}

/** `ref` as a plain `IssueRef`, whatever else it carries. */
function refJson(ref: IssueRef): IssueRef {
  return { repository: ref.repository, number: ref.number };
}

/**
 * The open issues a "Blocked by" line of `issue`'s body names with no
 * native edge from `issue`: a tracker error each.
 */
function missingEdgesOf(issue: FetchedIssue): BodyBlocker[] {
  return unwired(issue.blockers, issue.bodyBlockers).filter(
    (blocker) => blocker.state === "OPEN",
  );
}

/** The command that wires the native edge from `issue` to `blocker` (`docs/agents/issue-tracker.md`). */
function wireCommand(issue: IssueRef, blocker: BodyBlocker): string {
  return `gh api --method POST repos/${issue.repository}/issues/${String(issue.number)}/dependencies/blocked_by -F issue_id=${blocker.databaseId}`;
}

/** The open issues among `issue`'s native blockers. */
function openBlockersOf(issue: FetchedIssue): Blocker[] {
  return issue.blockers.filter((blocker) => blocker.state === "OPEN");
}

/**
 * `issues`, those of the run, in the run's order: their own order, each
 * issue kept after the open blockers it has among them. Each step takes
 * the first issue left whose blockers of the run are all placed, so an
 * issue waits for its blockers without moving them ahead of older ones.
 */
function runOrder(issues: readonly FetchedIssue[]): FetchedIssue[] {
  const inRun = new Set(issues.map(keyOf));
  const placed = new Set<string>();
  const left = [...issues];
  const ordered: FetchedIssue[] = [];
  while (left.length > 0) {
    const index = left.findIndex((issue) =>
      openBlockersOf(issue).every(
        (blocker) => !inRun.has(keyOf(blocker)) || placed.has(keyOf(blocker)),
      ),
    );
    // A cycle never reaches the run: it is waiting on itself.
    const [next] = left.splice(Math.max(index, 0), 1);
    placed.add(keyOf(next));
    ordered.push(next);
  }
  return ordered;
}

/**
 * `issue`, kept out of the run whose issues' keys are `inRun`, with the
 * first reason that holds: a failure of the rule, a tracker error, or an
 * open native blocker outside the run. Its `blockedBy` is its open native
 * blockers, and for a tracker error the open ones its body names with no
 * edge too.
 */
function skippedOf(
  issue: FetchedIssue,
  inRun: ReadonlySet<string>,
): SkippedJson {
  const failures = failuresOf(issue);
  const missing = missingEdgesOf(issue);
  const native = openBlockersOf(issue).map(refJson);
  const sentenceOf = (refs: readonly IssueRef[]) =>
    andList(refs.map((ref) => displayRef(issue.repository, ref)));
  const summary = {
    repository: issue.repository,
    number: issue.number,
    title: issue.title,
  };
  if (failures.length > 0) {
    return {
      ...summary,
      reason: "not-takeable",
      detail: `Not takeable: ${failures.join(", ")}.`,
      blockedBy: native,
      command: null,
    };
  }
  if (missing.length > 0) {
    return {
      ...summary,
      reason: "tracker-error",
      detail: `Its body's "Blocked by" line names ${sentenceOf(missing)}, open, with no native edge: wire ${missing.length === 1 ? "it" : "them"} with the command, then run again.`,
      blockedBy: [...native, ...missing.map(refJson)],
      command: missing
        .map((blocker) => wireCommand(issue, blocker))
        .join(" && "),
    };
  }
  return {
    ...summary,
    reason: "blocked-outside",
    detail: `Blocked by ${sentenceOf(native.filter((blocker) => !inRun.has(keyOf(blocker))))}, open and neither takeable nor waiting in this answer.`,
    blockedBy: native,
    command: null,
  };
}

/** The answer for `read.login` over what `main` read. */
export function takeableQuery(read: TrackerRead): AnswerJson {
  const claims = claimsOf(read);
  const candidates = candidatesOf(read, claims);
  const eligible = candidates.filter(
    (issue) =>
      failuresOf(issue).length === 0 && missingEdgesOf(issue).length === 0,
  );
  // The run: the least set closed under "every open blocker is in it", the
  // takeable issues, then what waits only on them, until nothing joins.
  const inRun = new Set<string>();
  for (let grown = true; grown;) {
    grown = false;
    for (const issue of eligible) {
      if (
        !inRun.has(keyOf(issue)) &&
        openBlockersOf(issue).every((blocker) => inRun.has(keyOf(blocker)))
      ) {
        inRun.add(keyOf(issue));
        grown = true;
      }
    }
  }
  const takeable: FetchedIssue[] = [];
  const waiting: FetchedIssue[] = [];
  for (const issue of runOrder(
    eligible.filter((issue) => inRun.has(keyOf(issue))),
  )) {
    (openBlockersOf(issue).length === 0 ? takeable : waiting).push(issue);
  }
  const skipped = candidates
    .filter(
      (issue) =>
        !inRun.has(keyOf(issue)) && (read.given !== null || outsideSpec(issue)),
    )
    .map((issue) => skippedOf(issue, inRun));
  return {
    login: read.login,
    takeable: takeable.map(issueJson),
    waiting: waiting.map((issue) => ({
      ...issueJson(issue),
      blockedBy: openBlockersOf(issue).map(refJson),
    })),
    held: claims.filter(outsideSpec).map((issue) => ({
      ...issueJson(issue),
      pullRequests: issue.pullRequests.map(refJson),
    })),
    otherClaims: claims
      .filter((issue) => !outsideSpec(issue))
      .map((issue) => ({
        ...issueJson(issue),
        spec: issue.parent?.spec === true ? refJson(issue.parent) : null,
      })),
    skipped,
  };
}

// The text `main` prints without `--json`.

/** The library: the repository a bare `<n>` names, and the one refs are written from. */
const LIBRARY = BOARD_REPOSITORIES[0];

/** The lines of one list: one per issue, or `- none`. */
function renderList<T extends IssueRef & { title: string }>(
  issues: readonly T[],
  tail: (issue: T) => string = () => "",
): string {
  return issues.length === 0
    ? "- none\n"
    : issues
        .map(
          (issue) =>
            `- ${displayRef(LIBRARY, issue)} ${issue.title}${tail(issue)}\n`,
        )
        .join("");
}

/** `answer` as `main` prints it without `--json`. */
export function renderAnswer(answer: AnswerJson): string {
  const refs = (list: readonly IssueRef[]) =>
    list.map((ref) => displayRef(LIBRARY, ref));
  return (
    `Issues outside a Spec of ${andList(BOARD_REPOSITORIES)}, for @${answer.login}.\n` +
    "\nTakeable now, in the run's order:\n" +
    renderList(answer.takeable) +
    "\nWaiting on blockers of this run, in the run's order:\n" +
    renderList(
      answer.waiting,
      (issue) => `: blocked by ${andList(refs(issue.blockedBy))}`,
    ) +
    `\nHeld by @${answer.login}:\n` +
    renderList(answer.held, (issue) =>
      issue.pullRequests.length === 0
        ? ": no open pull request"
        : `: ${refs(issue.pullRequests)
            .map((ref) => `pull request ${ref}`)
            .join(", ")}`,
    ) +
    `\nOther Claims of @${answer.login}:\n` +
    renderList(answer.otherClaims, (issue) =>
      issue.spec === null
        ? ""
        : `: a Ticket of the Spec ${displayRef(LIBRARY, issue.spec)}`,
    ) +
    "\nSkipped:\n" +
    renderList(
      answer.skipped,
      (issue) =>
        `: ${issue.detail}${issue.command === null ? "" : ` Command: ${issue.command}`}`,
    )
  );
}

// The GitHub API: reading the tracker.

/** Configuration the script cannot use, or an answer it cannot read. */
export class IssuesTakeableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "IssuesTakeableError";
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

/** The name of a document's operation (`query Viewer` gives `Viewer`). */
function operationName(query: string): string {
  return /^\s*query\s+(\w+)/.exec(query)?.[1] ?? "The query";
}

/**
 * The `data` of the GraphQL document `query`; GitHub answers errors with a
 * 200 too. With `notFound`, an answer whose errors are all `NOT_FOUND`
 * keeps its data, the missing nodes `null`.
 */
async function graphql(
  api: Api,
  query: string,
  variables: Readonly<Record<string, unknown>>,
  { notFound = false }: { notFound?: boolean } = {},
): Promise<Record<string, unknown>> {
  const operation = operationName(query);
  const { status, body } = await api({
    method: "POST",
    endpoint: "/graphql",
    body: { query, variables },
  });
  if (status !== 200 || !isRecord(body)) {
    throw new IssuesTakeableError(
      `${operation} answered ${
        isRecord(body) && typeof body.message === "string"
          ? `${String(status)} ${body.message}`
          : String(status)
      }.`,
    );
  }
  const errors = Array.isArray(body.errors) ? (body.errors as unknown[]) : [];
  if (
    errors.length > 0 &&
    !(notFound && errors.every((error) => at(error, "type") === "NOT_FOUND"))
  ) {
    const messages = errors.map((error) =>
      isRecord(error) && typeof error.message === "string"
        ? error.message
        : JSON.stringify(error),
    );
    throw new IssuesTakeableError(
      `${operation} answered: ${messages.join("; ")}`,
    );
  }
  if (!isRecord(body.data)) {
    throw new IssuesTakeableError(`${operation} answered no data.`);
  }
  return body.data;
}

/** More blockers than an issue has: the query reads them in one page. */
const BLOCKER_PAGE = 50;

/**
 * The fields of an issue the query reads (an issue holds at most ten
 * assignees, and a few pull requests GitHub links), as an inline fragment,
 * so that `issueOrPullRequest` reads them too.
 */
const ISSUE_FIELDS = `__typename
      ... on Issue {
        number title state createdAt body
        repository { nameWithOwner }
        author { __typename login }
        labels(first: 50) { nodes { name } }
        assignees(first: 20) { nodes { login } }
        parent { number repository { nameWithOwner } labels(first: 50) { nodes { name } } }
        blockedBy(first: ${String(BLOCKER_PAGE)}) {
          totalCount
          nodes { number state repository { nameWithOwner } }
        }
        closedByPullRequestsReferences(first: 20, includeClosedPrs: false) {
          nodes { ${PULL_REQUEST_FIELDS} }
        }
      }`;

/**
 * The fields of an issue a body's "Blocked by" line names: its database id
 * is the `issue_id` that wires an edge, a string since it outgrew GraphQL's
 * `Int`.
 */
const NAMED_FIELDS = `__typename
      ... on Issue { number state fullDatabaseId repository { nameWithOwner } }`;

const VIEWER_QUERY = "query Viewer { viewer { login } }";

/** The open `ready-for-agent` issues of `$owner/$name`, a page at a time. */
const READY_QUERY = `query ReadyIssues($owner: String!, $name: String!, $first: Int!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, labels: ["${READY_LABEL}"], first: $first, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

/** The open issues of `$owner/$name` assigned to `$login`, a page at a time. */
const ASSIGNED_QUERY = `query AssignedIssues($owner: String!, $name: String!, $login: String!, $first: Int!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, filterBy: { assignee: $login }, first: $first, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

/**
 * The query reading `count` issues by number with `fields`, the `i`th as
 * `r<i>` with the variables `o<i>`, `n<i>` (its repository's owner and
 * name) and `k<i>` (its number). `issueOrPullRequest`, since `#<n>` may
 * name a pull request.
 */
function issuesQuery(count: number, fields: string): string {
  const indexes = Array.from({ length: count }, (_, index) => String(index));
  return `query Issues(${indexes.map((i) => `$o${i}: String!, $n${i}: String!, $k${i}: Int!`).join(", ")}) {
${indexes
  .map(
    (i) => `  r${i}: repository(owner: $o${i}, name: $n${i}) {
    issueOrPullRequest(number: $k${i}) {
      ${fields}
    }
  }`,
  )
  .join("\n")}
}`;
}

/** The issues one page of a list reads. */
const ISSUES_PAGE = 50;

/** The issues one query reads by number. */
const BY_NUMBER_CHUNK = 50;

/** More pages than a list of issues fills: a guard against a cursor that never ends. */
const MAX_PAGES = 50;

/** `owner` and `name` of `repository`, `owner/name`. */
function ownerAndName(repository: string): { owner: string; name: string } {
  const slash = repository.indexOf("/");
  return {
    owner: repository.slice(0, slash),
    name: repository.slice(slash + 1),
  };
}

/** Every node of the issues of `repository` that `query` lists, page after page. */
async function readIssuePages(
  api: Api,
  query: string,
  repository: string,
  variables: Readonly<Record<string, unknown>> = {},
): Promise<unknown[]> {
  const nodes: unknown[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < MAX_PAGES; pages += 1) {
    const data = await graphql(api, query, {
      ...ownerAndName(repository),
      ...variables,
      first: ISSUES_PAGE,
      cursor,
    });
    const connection = at(data, "repository", "issues");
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
  throw new IssuesTakeableError(
    `${operationName(query)} answered more than ${String(MAX_PAGES)} pages.`,
  );
}

/**
 * The `issueOrPullRequest` node of each of `refs`, in their order, read
 * with `fields`; `null` for one that does not exist when `notFound`, else
 * GitHub's error.
 */
async function readByNumber(
  api: Api,
  refs: readonly IssueRef[],
  fields: string,
  notFound: boolean,
): Promise<unknown[]> {
  const nodes: unknown[] = [];
  for (let start = 0; start < refs.length; start += BY_NUMBER_CHUNK) {
    const chunk = refs.slice(start, start + BY_NUMBER_CHUNK);
    const variables: Record<string, unknown> = {};
    chunk.forEach((ref, index) => {
      const { owner, name } = ownerAndName(ref.repository);
      variables[`o${String(index)}`] = owner;
      variables[`n${String(index)}`] = name;
      variables[`k${String(index)}`] = ref.number;
    });
    const data = await graphql(
      api,
      issuesQuery(chunk.length, fields),
      variables,
      { notFound },
    );
    chunk.forEach((_, index) => {
      const node = at(data, `r${String(index)}`, "issueOrPullRequest");
      nodes.push(node === undefined ? null : node);
    });
  }
  return nodes;
}

/** An issue's `OPEN` or `CLOSED`, or an error naming `what` it belongs to. */
function issueState(value: unknown, what: string): "OPEN" | "CLOSED" {
  if (value !== "OPEN" && value !== "CLOSED") {
    throw new IssuesTakeableError(
      `The query answered ${what} without a state.`,
    );
  }
  return value;
}

/** The repository and number of an issue or pull request node, or an error naming `what`. */
function readRef(node: unknown, what: string): IssueRef {
  const repository = at(node, "repository", "nameWithOwner");
  const number = at(node, "number");
  if (typeof repository !== "string" || typeof number !== "number") {
    throw new IssuesTakeableError(
      `The query answered ${what} without a number and a repository.`,
    );
  }
  return { repository, number };
}

/** The `field` of each node of a connection: the names of labels, the logins of users. */
function namesOf(connection: unknown, field: "name" | "login"): string[] {
  return nodesOf(connection).flatMap((node) => {
    const value = at(node, field);
    return typeof value === "string" ? [value] : [];
  });
}

/** A "Blocked by" line: the words, bold or not, a colon or not, then the rest of the line. */
const BLOCKED_BY_LINE =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__)?blocked by(?:\*\*|__)?\s*:?\s*(?:\*\*|__)?(.*)$/i;

/** An issue's URL: its repository and number. */
const ISSUE_URL =
  /https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9_.-]+)\/issues\/(\d+)/g;

/** An issue's reference: its repository or none, its number. */
const ISSUE_REFERENCE = /(?:\b([A-Za-z0-9-]+\/[A-Za-z0-9_.-]+))?#(\d+)\b/g;

/** A code span: a run of backticks, what it holds, and the same run again. */
const CODE_SPAN = /(`+)[^`]*?\1/g;

/**
 * The issues the "Blocked by" lines of `body` name (`Blocked by: #<n>,
 * #<n>`, `docs/agents/issue-tracker.md`), by reference or URL, in their
 * order, once each; `#<n>` names an issue of `repository`. Nothing inside
 * code counts.
 */
function blockedByLines(body: string, repository: string): IssueRef[] {
  const found = new Map<string, IssueRef>();
  const add = (written: string | undefined, number: string) => {
    const ref = { repository: written ?? repository, number: Number(number) };
    if (!found.has(keyOf(ref))) found.set(keyOf(ref), ref);
  };
  let fence = false;
  for (const line of linesOf(body)) {
    if (isFence(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const rest = BLOCKED_BY_LINE.exec(line.replace(CODE_SPAN, " "))?.[1];
    if (rest === undefined) continue;
    for (const match of rest.matchAll(ISSUE_URL)) add(match[1], match[2]);
    for (const match of rest
      .replace(ISSUE_URL, " ")
      .matchAll(ISSUE_REFERENCE)) {
      add(match.at(1), match[2]);
    }
  }
  return [...found.values()];
}

/** An issue as read, before its body's blockers and its pull requests into `next` are. */
interface ReadIssue {
  issue: Omit<FetchedIssue, "bodyBlockers" | "pullRequests">;
  /** The issues its body's "Blocked by" lines name. */
  named: IssueRef[];
  /** The nodes of its `closedByPullRequestsReferences`. */
  linked: unknown[];
}

/** An issue from its node; an error when it has more blockers than were read. */
function readIssueOf(node: unknown): ReadIssue {
  const ref = readRef(node, "an issue");
  const name = fullRef(ref);
  const blockedBy = at(node, "blockedBy");
  const blockers = nodesOf(blockedBy).map((blocker) => ({
    ...readRef(blocker, `a blocker of ${name}`),
    state: issueState(at(blocker, "state"), `a blocker of ${name}`),
  }));
  const total = at(blockedBy, "totalCount");
  if (typeof total !== "number" || total > blockers.length) {
    throw new IssuesTakeableError(
      `${name} is blocked by ${String(total)} issues, more than the ${String(blockers.length)} read: the query cannot say whether one is open.`,
    );
  }
  const parent = at(node, "parent");
  const title = at(node, "title");
  const createdAt = at(node, "createdAt");
  const body = at(node, "body");
  return {
    issue: {
      ...ref,
      title: typeof title === "string" ? title : "",
      state: issueState(at(node, "state"), name),
      createdAt: typeof createdAt === "string" ? createdAt : "",
      labels: namesOf(at(node, "labels"), "name"),
      assignees: namesOf(at(node, "assignees"), "login"),
      bot: at(node, "author", "__typename") === "Bot",
      parent: isRecord(parent)
        ? {
            ...readRef(parent, `the parent of ${name}`),
            spec: namesOf(at(parent, "labels"), "name").includes(SPEC_LABEL),
          }
        : null,
      blockers,
    },
    named: blockedByLines(typeof body === "string" ? body : "", ref.repository),
    linked: nodesOf(at(node, "closedByPullRequestsReferences")),
  };
}

/**
 * The issues among `refs`, open or closed, with their database ids: a
 * number that names a pull request or nothing is none.
 */
async function readNamed(
  api: Api,
  refs: readonly IssueRef[],
): Promise<Map<string, BodyBlocker>> {
  const found = new Map<string, BodyBlocker>();
  for (const node of await readByNumber(api, refs, NAMED_FIELDS, true)) {
    if (at(node, "__typename") !== "Issue") continue;
    const ref = readRef(node, "an issue a body names");
    const databaseId = at(node, "fullDatabaseId");
    if (typeof databaseId !== "string" && typeof databaseId !== "number") {
      throw new IssuesTakeableError(
        `The query answered ${fullRef(ref)} without a database id.`,
      );
    }
    found.set(keyOf(ref), {
      ...ref,
      state: issueState(at(node, "state"), fullRef(ref)),
      databaseId: String(databaseId),
    });
  }
  return found;
}

/**
 * What `main` reads of the tracker through `api`: the token's login; its
 * open issues of the Board repositories; the issues of `given`, or every
 * open `ready-for-agent` one; then the issues their bodies' "Blocked by"
 * lines name with no native edge, and the open pull requests into `next`
 * of each repository of the login's issues, read once each.
 */
async function readTracker(
  api: Api,
  given: readonly IssueRef[] | null,
): Promise<TrackerRead> {
  const login = at(await graphql(api, VIEWER_QUERY, {}), "viewer", "login");
  if (typeof login !== "string") {
    throw new IssuesTakeableError("Viewer answered no login.");
  }
  const nodes: unknown[] = [];
  for (const repository of BOARD_REPOSITORIES) {
    nodes.push(
      ...(await readIssuePages(api, ASSIGNED_QUERY, repository, { login })),
    );
  }
  if (given === null) {
    for (const repository of BOARD_REPOSITORIES) {
      nodes.push(...(await readIssuePages(api, READY_QUERY, repository)));
    }
  } else {
    const givenNodes = await readByNumber(api, given, ISSUE_FIELDS, false);
    givenNodes.forEach((node, index) => {
      if (at(node, "__typename") !== "Issue") {
        throw new IssuesTakeableError(
          `${fullRef(given[index])} is a pull request, not an issue.`,
        );
      }
    });
    nodes.push(...givenNodes);
  }
  const issues = [
    ...new Map(
      nodes.map((node) => {
        const issueRead = readIssueOf(node);
        return [keyOf(issueRead.issue), issueRead];
      }),
    ).values(),
  ];
  const toResolve = new Map<string, IssueRef>();
  for (const { issue, named } of issues) {
    for (const ref of unwired(issue.blockers, named)) {
      toResolve.set(keyOf(ref), ref);
    }
  }
  const resolved = await readNamed(api, [...toResolve.values()]);
  const repositories = [
    ...new Set(
      issues
        .filter(({ issue }) => assignedTo(issue, login))
        .map(({ issue }) => issue.repository),
    ),
  ];
  const intoNext =
    repositories.length === 0
      ? []
      : await readOpenPullRequestsIntoNext(api, repositories);
  return {
    login,
    given,
    issues: issues.map(({ issue, named, linked }) => ({
      ...issue,
      bodyBlockers: named.flatMap((ref) => {
        const found = resolved.get(keyOf(ref));
        return found === undefined ? [] : [found];
      }),
      pullRequests: openClosingPullRequests(issue, linked, intoNext).map(
        refJson,
      ),
    })),
  };
}

// The CLI.

const USAGE =
  "Usage: node release/src/issues-takeable.ts [<n> | <owner/name>#<n> | <issue URL>]... [--json]\n";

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

/** How long one call to `gh` may take. */
const TIMEOUT_MS = 30_000;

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
    throw new IssuesTakeableError(`${what} failed: ${reason}`);
  }
}

/** The flag that prints the answer as JSON, anywhere among the arguments. */
const JSON_FLAG = "--json";

/** An issue's argument: `<n>` or `#<n>`, `owner/name#<n>`, or its URL. */
const ISSUE_ARGUMENTS: readonly RegExp[] = [
  /^#?()([1-9]\d*)$/,
  /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/,
  /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/([1-9]\d*)\/?(?:[?#].*)?$/,
];

/**
 * The issue `arg` names, in the spelling of its Board repository; `null`
 * when it names none, or one outside the Board repositories.
 */
function issueArgument(arg: string): IssueRef | null {
  for (const pattern of ISSUE_ARGUMENTS) {
    const match = pattern.exec(arg);
    if (match === null) continue;
    const written = match[1] === "" ? LIBRARY : match[1];
    const repository = BOARD_REPOSITORIES.find((board) =>
      sameRepository(board, written),
    );
    return repository === undefined
      ? null
      : { repository, number: Number(match[2]) };
  }
  return null;
}

/**
 * The issues given, `null` when none is, and whether `--json` is among
 * `args`; `null` when they are no usage: any other flag is none.
 */
function argumentsOf(
  args: readonly string[],
): { given: IssueRef[] | null; json: boolean } | null {
  const positional = args.filter((arg) => arg !== JSON_FLAG);
  const given: IssueRef[] = [];
  for (const arg of positional) {
    const ref = issueArgument(arg);
    if (ref === null) return null;
    given.push(ref);
  }
  return {
    given: given.length === 0 ? null : given,
    json: positional.length < args.length,
  };
}

/**
 * Prints the takeable query's answer for the login of the token
 * (`GH_TOKEN`, else `GITHUB_TOKEN`, else `gh auth token`), read through
 * the API at `GITHUB_API_URL`: over the issues `args` name, in their
 * order, or every open `ready-for-agent` issue of the Board repositories.
 * With `--json` among `args`, it prints `AnswerJson`'s object and a final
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
    const answer = takeableQuery(await readTracker(api, target.given));
    output.stdout(
      target.json
        ? `${JSON.stringify(answer, null, 2)}\n`
        : renderAnswer(answer),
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
