/**
 * What the board tests share: a project the script already set up and one
 * as GitHub creates it, both as the API answers them, issues and items as
 * the reconcile reads them, and GitHub's GraphQL endpoint as a fake that
 * answers each operation from a state and records what it receives.
 */
import {
  BOARD_OWNER,
  BOARD_README,
  BOARD_REPOSITORIES,
  BOARD_TITLE,
  BOARD_VIEWS,
  BOARD_WORKFLOWS,
  STATUS_OPTIONS,
  type BoardIssue,
  type BoardPullRequest,
  type BoardState,
  type ProjectItem,
  type ProjectState,
  type ProjectWorkflow,
  type SubIssue,
} from "../../src/board.js";
import { gitHubApi } from "../../src/cli/common.js";
import { operationName } from "../../src/github-graphql.js";
import type { GitHubApi } from "../../src/repo-settings.js";
import { isRecord } from "../../src/unknown.js";

export const API = "https://api.github.com";

/** The built-in fields of a project, in GitHub's order. */
const FIELD_NAMES = [
  "Title",
  "Assignees",
  "Status",
  "Labels",
  "Linked pull requests",
  "Milestone",
  "Repository",
  "Reviewers",
  "Parent issue",
  "Sub-issues progress",
];

/** The id the fixtures give the field `name` of the project `prefix`. */
export const fieldId = (prefix: string, name: string) =>
  `${prefix}_${name.toLowerCase().replaceAll(/\W+/g, "_")}`;

/**
 * The built-in workflows of the live project as read on 2026-11-26
 * (`ProjectV2.workflows` of project 5, #968), in GitHub's order: five on.
 */
export const MEASURED_WORKFLOWS: readonly ProjectWorkflow[] = [
  { name: "Auto-add sub-issues to project", enabled: true },
  { name: "Auto-close issue", enabled: true },
  { name: "Item added to project", enabled: false },
  { name: "Item closed", enabled: true },
  { name: "Pull request linked to issue", enabled: true },
  { name: "Pull request merged", enabled: true },
];

/** A project the script already set up: everything as committed. */
export const CONFIGURED: ProjectState = {
  id: "PVT_board",
  number: 7,
  url: `https://github.com/users/${BOARD_OWNER}/projects/7`,
  title: BOARD_TITLE,
  public: true,
  readme: BOARD_README,
  fields: FIELD_NAMES.map((name) =>
    name === "Status"
      ? {
          id: "PVTSSF_status",
          name,
          dataType: "SINGLE_SELECT",
          options: STATUS_OPTIONS.map((option, i) => ({
            id: `opt${String(i)}`,
            ...option,
          })),
        }
      : { id: fieldId("PVTF", name), name, dataType: "BUILT_IN" },
  ),
  views: BOARD_VIEWS.map((view, i) => ({
    id: `PVTV_${String(i + 1)}`,
    name: view.name,
    layout: view.layout,
    fields: [...view.fields],
  })),
  repositories: [...BOARD_REPOSITORIES],
  workflows: BOARD_WORKFLOWS.map(({ name, enabled }) => ({ name, enabled })),
};

/**
 * A project as GitHub creates it: private, no README, a default table view
 * and the Status options a fresh project is believed to come with (they are
 * not documented). Its built-in workflows are an assumption too: those of
 * the live project when first read, which someone may have set before.
 */
export const FRESH: ProjectState = {
  id: "PVT_new",
  number: 8,
  url: `https://github.com/users/${BOARD_OWNER}/projects/8`,
  title: BOARD_TITLE,
  public: false,
  readme: null,
  fields: FIELD_NAMES.map((name) =>
    name === "Status"
      ? {
          id: "PVTSSF_new",
          name,
          dataType: "SINGLE_SELECT",
          options: [
            { id: "new_todo", name: "Todo", color: "GRAY", description: "" },
            {
              id: "new_in_progress",
              name: "In Progress",
              color: "YELLOW",
              description: "",
            },
            { id: "new_done", name: "Done", color: "GREEN", description: "" },
          ],
        }
      : { id: fieldId("NEW", name), name, dataType: "BUILT_IN" },
  ),
  views: [
    {
      id: "PVTV_new_1",
      name: "View 1",
      layout: "TABLE_LAYOUT",
      fields: ["Title", "Assignees", "Status"],
    },
  ],
  repositories: [],
  workflows: MEASURED_WORKFLOWS,
};

export const REPOSITORY_IDS: Readonly<Record<string, string>> =
  Object.fromEntries(
    BOARD_REPOSITORIES.map((repository, i) => [
      repository,
      `R_${String(i + 1)}`,
    ]),
  );

/** The state read as the owner, with the configured project. */
export const STATE: BoardState = {
  viewer: BOARD_OWNER,
  ownerId: "U_owner",
  repositoryIds: REPOSITORY_IDS,
  project: CONFIGURED,
};

/** The library and the Template, as `owner/name`. */
export const [LIBRARY, TEMPLATE] = BOARD_REPOSITORIES;

/**
 * The ids of the two labels `board:labels` writes, in each Board
 * repository: what the `Labels` query answers by default.
 */
export const LABEL_IDS: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  [LIBRARY]: {
    "needs-split": "LA_split",
    "ready-for-agent": "LA_ready",
  },
  [TEMPLATE]: {
    "needs-split": "LA_t_split",
    "ready-for-agent": "LA_t_ready",
  },
};

/**
 * The ids of GitHub's seven Issue statuses, the same in each Board
 * repository as measured on 2026-11-26: what a test passes as
 * `issueStatusIds` for a repository that has them.
 */
export const ISSUE_STATUS_IDS: Readonly<Record<string, string>> = {
  Backlog: "IS_backlog",
  Todo: "IS_todo",
  "In progress": "IS_in_progress",
  "In review": "IS_in_review",
  Done: "IS_done",
  "Not planned": "IS_not_planned",
  Duplicate: "IS_duplicate",
};

/** A third repository of the owner, whose issues are not members. */
export const OTHER = `${BOARD_OWNER}/other`;

/** When the reconcile tests run: the archive clock is read against it. */
export const NOW = new Date("2026-10-07T12:00:00Z");

/** An ISO date `days` days before `NOW`. */
export const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

/**
 * An open issue `number` of the library, updated yesterday, with no label,
 * no assignee, no parent, nothing closing or blocking it and no sub-issue:
 * Backlog. `more` overrides any field; a Template issue says so with
 * `repository: TEMPLATE`.
 */
export function issue(
  number: number,
  more: Partial<BoardIssue> = {},
): BoardIssue {
  const repository = more.repository ?? LIBRARY;
  return {
    id: `I_${repository === LIBRARY ? "" : "t"}${String(number)}`,
    number,
    repository,
    state: "OPEN",
    updatedAt: daysAgo(1),
    bot: false,
    labels: [],
    assignees: [],
    parent: null,
    pullRequests: [],
    blockedBy: 0,
    subIssues: [],
    ...more,
  };
}

/** The item that holds `issue`, with the Status `status` (`null`: none set). */
export function item(
  issue: BoardIssue,
  status: string | null,
  more: Partial<ProjectItem> = {},
): ProjectItem {
  return {
    id: `PVTI_${issue.id}`,
    archived: false,
    content: { type: "ISSUE", issue },
    status,
    ...more,
  };
}

/** A Closing pull request of a library issue, #40 into `master`. */
export function pullRequest(
  state: BoardPullRequest["state"],
  draft = false,
): BoardPullRequest {
  return {
    repository: LIBRARY,
    number: 40,
    base: "master",
    state,
    draft,
    mergeCommit: state === "merged" ? "c".repeat(40) : null,
  };
}

/** An open pull request into `next`, which GitHub links to no issue: its body names what it closes. */
export interface PullIntoNext {
  repository: string;
  number: number;
  body: string;
  draft?: boolean;
}

/** An open sub-issue of the library. */
export const sub = (number: number, repository = LIBRARY): SubIssue => ({
  repository,
  number,
  state: "OPEN",
});

/** A wayfinder map of the library, as the parent of an issue. */
export const MAP = {
  repository: LIBRARY,
  number: 518,
  labels: ["wayfinder:map"],
};

/** A Spec of the library, as the parent of an issue. */
export const SPEC = { repository: LIBRARY, number: 529, labels: ["spec"] };

/**
 * `issue` as the `BoardIssue` fragment answers it, by `author`: by default
 * Renovate for a bot's issue and a person for any other.
 */
export function issueNode(
  issue: BoardIssue,
  author: unknown = issue.bot
    ? { __typename: "Bot", login: "renovate" }
    : { __typename: "User", login: "alice" },
): Record<string, unknown> {
  const names = (values: readonly string[], key: string) => ({
    nodes: values.map((value) => ({ [key]: value })),
  });
  return {
    id: issue.id,
    number: issue.number,
    state: issue.state,
    updatedAt: issue.updatedAt,
    repository: { nameWithOwner: issue.repository },
    author,
    labels: names(issue.labels, "name"),
    assignees: names(issue.assignees, "login"),
    parent:
      issue.parent === null
        ? null
        : {
            id: `I_parent_${String(issue.parent.number)}`,
            number: issue.parent.number,
            repository: { nameWithOwner: issue.parent.repository },
            labels: names(issue.parent.labels, "name"),
          },
    closedByPullRequestsReferences: {
      nodes: issue.pullRequests.map(pullRequestNode),
    },
    issueDependenciesSummary: { blockedBy: issue.blockedBy },
    subIssues: {
      nodes: issue.subIssues.map(({ repository, number, state }) => ({
        id: `I_sub_${String(number)}`,
        number,
        state,
        repository: { nameWithOwner: repository },
      })),
    },
  };
}

/** A pull request as GitHub's GraphQL API answers it, with the fields of `PULL_REQUEST_FIELDS`. */
function pullRequestNode(
  pullRequest: BoardPullRequest & { body?: string },
): Record<string, unknown> {
  return {
    number: pullRequest.number,
    state: pullRequest.state.toUpperCase(),
    isDraft: pullRequest.draft,
    baseRefName: pullRequest.base,
    mergeCommit:
      pullRequest.mergeCommit === null
        ? null
        : { oid: pullRequest.mergeCommit },
    repository: { nameWithOwner: pullRequest.repository },
    ...(pullRequest.body === undefined ? {} : { body: pullRequest.body }),
  };
}

/** `item` as `ProjectItems` answers it. */
export function itemNode(item: ProjectItem): Record<string, unknown> {
  const { content } = item;
  return {
    id: item.id,
    type: content.type,
    isArchived: item.archived,
    content:
      content.type === "ISSUE"
        ? { __typename: "Issue", ...issueNode(content.issue) }
        : content.type === "PULL_REQUEST"
          ? {
              __typename: "PullRequest",
              number: content.number,
              repository: { nameWithOwner: content.repository },
            }
          : content.type === "DRAFT_ISSUE"
            ? { __typename: "DraftIssue" }
            : null,
    status: item.status === null ? null : { name: item.status },
  };
}

export interface Sent {
  kind: "query" | "mutation";
  operation: string;
  /** The document, as sent. */
  query: string;
  variables: Record<string, unknown>;
  authorization: string | null;
}

/** The JSON body GitHub answers an operation with. */
export type Answers = (
  operation: string,
  variables: Record<string, unknown>,
) => unknown;

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** One page holding every node, the last one. */
const page = (nodes: unknown[]) => ({
  pageInfo: { hasNextPage: false, endCursor: null },
  nodes,
});

/**
 * Answers that read `state` and, once `CreateProject` was answered with its
 * id, the project `created`; the project's items are `items` and the open
 * issues of both repositories `issues` (none by default), each by its
 * author in `authors` under its key (`owner/name#number`) when there, by
 * `issueNode`'s default otherwise, and the open pull requests into `next`
 * of each repository `intoNext` (none by default); the labels of `board:labels` are
 * `labelIds` (`LABEL_IDS` by default) and the Issue statuses of each
 * repository `issueStatusIds` (none by default: no repository has Issue
 * statuses), the Issue status of an open issue being `issueStatuses` under
 * its key when there; every mutation
 * succeeds but `failing`, refused with an error, and an add answers the id
 * `PVTI_<the content id>`.
 */
export function reading(
  state: BoardState,
  options: {
    created?: ProjectState;
    failing?: string;
    items?: readonly ProjectItem[];
    issues?: readonly BoardIssue[];
    intoNext?: readonly PullIntoNext[];
    authors?: Readonly<Record<string, unknown>>;
    labelIds?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    issueStatusIds?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    issueStatuses?: Readonly<Record<string, string>>;
  } = {},
): Answers {
  const projects = [state.project, options.created ?? null];
  const projectOf = (id: unknown) =>
    projects.find((project) => project !== null && project.id === id) ?? null;
  return (operation, variables) => {
    if (operation === options.failing) {
      return {
        errors: [
          {
            type: "FORBIDDEN",
            message: "Resource not accessible by personal access token",
          },
        ],
      };
    }
    const project = projectOf(variables.projectId);
    switch (operation) {
      case "Owner":
        return {
          data: {
            viewer: { login: state.viewer },
            user: { id: state.ownerId },
          },
        };
      case "Repository":
        return {
          data: {
            repository: {
              id:
                state.repositoryIds[
                  `${text(variables.owner)}/${text(variables.name)}`
                ] ?? null,
            },
          },
        };
      case "Projects":
        return {
          data: {
            user: {
              projectsV2: page(
                state.project === null
                  ? []
                  : [{ id: state.project.id, title: state.project.title }],
              ),
            },
          },
        };
      case "Project":
        return {
          data: {
            node:
              project === null
                ? null
                : {
                    id: project.id,
                    number: project.number,
                    title: project.title,
                    url: project.url,
                    public: project.public,
                    readme: project.readme,
                  },
          },
        };
      case "ProjectFields":
        return {
          data: {
            node: {
              fields: page(
                (project?.fields ?? []).map(
                  ({ id, name, dataType, options: fieldOptions }) => ({
                    id,
                    name,
                    dataType,
                    ...(fieldOptions === undefined
                      ? {}
                      : { options: fieldOptions }),
                  }),
                ),
              ),
            },
          },
        };
      case "ProjectViews":
        return {
          data: {
            node: {
              views: page(
                (project?.views ?? []).map(({ id, name, layout, fields }) => ({
                  id,
                  name,
                  layout,
                  configuration: {
                    visibleFields: {
                      nodes: fields.map((field) => ({ name: field })),
                    },
                  },
                })),
              ),
            },
          },
        };
      case "ProjectRepositories":
        return {
          data: {
            node: {
              repositories: page(
                (project?.repositories ?? []).map((nameWithOwner) => ({
                  nameWithOwner,
                })),
              ),
            },
          },
        };
      case "ProjectWorkflows":
        return {
          data: {
            node: {
              workflows: page(
                (project?.workflows ?? []).map(({ name, enabled }) => ({
                  name,
                  enabled,
                })),
              ),
            },
          },
        };
      case "ProjectItems":
        return {
          data: {
            node:
              project === null
                ? null
                : { items: page((options.items ?? []).map(itemNode)) },
          },
        };
      case "OpenIssues":
        return {
          data: {
            repository: {
              issues: page(
                (options.issues ?? [])
                  .filter(
                    ({ repository, state }) =>
                      repository ===
                        `${text(variables.owner)}/${text(variables.name)}` &&
                      state === "OPEN",
                  )
                  .map((issue) => {
                    const key = `${issue.repository}#${String(issue.number)}`;
                    return options.authors !== undefined &&
                      key in options.authors
                      ? issueNode(issue, options.authors[key])
                      : issueNode(issue);
                  }),
              ),
            },
          },
        };
      case "OpenPullRequestsIntoNext":
        return {
          data: {
            repository: {
              pullRequests: page(
                (options.intoNext ?? [])
                  .filter(
                    ({ repository }) =>
                      repository ===
                      `${text(variables.owner)}/${text(variables.name)}`,
                  )
                  .map(({ repository, number, body, draft = false }) =>
                    pullRequestNode({
                      repository,
                      number,
                      base: "next",
                      state: "open",
                      draft,
                      mergeCommit: null,
                      body,
                    }),
                  ),
              ),
            },
          },
        };
      case "CreateProject": {
        const created = options.created ?? FRESH;
        return {
          data: {
            createProjectV2: {
              projectV2: {
                id: created.id,
                number: created.number,
                url: created.url,
              },
            },
          },
        };
      }
      case "Labels": {
        const ids =
          (options.labelIds ?? LABEL_IDS)[
            `${text(variables.owner)}/${text(variables.name)}`
          ] ?? {};
        const label = (name: string) =>
          name in ids ? { id: ids[name] } : null;
        return {
          data: {
            repository: {
              needsSplit: label("needs-split"),
              readyForAgent: label("ready-for-agent"),
            },
          },
        };
      }
      case "IssueStatuses": {
        const ids =
          options.issueStatusIds?.[
            `${text(variables.owner)}/${text(variables.name)}`
          ];
        return {
          data: {
            repository: {
              planningStatuses:
                ids === undefined
                  ? null
                  : {
                      nodes: Object.entries(ids).map(([name, id]) => ({
                        id,
                        name,
                      })),
                    },
            },
          },
        };
      }
      case "OpenIssueStatuses": {
        const repository = `${text(variables.owner)}/${text(variables.name)}`;
        return {
          data: {
            repository: {
              issues: page(
                (options.issues ?? [])
                  .filter(
                    (issue) =>
                      issue.repository === repository && issue.state === "OPEN",
                  )
                  .map(({ number }) => {
                    const name =
                      options.issueStatuses?.[
                        `${repository}#${String(number)}`
                      ];
                    return {
                      number,
                      status: name === undefined ? null : { name },
                    };
                  }),
              ),
            },
          },
        };
      }
      case "AddItem":
        return {
          data: {
            addProjectV2ItemById: {
              item: { id: `PVTI_${text(variables.contentId)}` },
            },
          },
        };
      default:
        return { data: { [operation]: { ok: true } } };
    }
  };
}

/**
 * GitHub's GraphQL endpoint as a `fetch`: answers `POST /graphql` from
 * `answers`, 404 to anything else, and records each request in `sent`.
 */
export function graphQlFetch(
  answers: Answers,
  sent: Sent[] = [],
): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const body: unknown = JSON.parse(await request.text());
    if (
      request.url !== `${API}/graphql` ||
      request.method !== "POST" ||
      !isRecord(body) ||
      typeof body.query !== "string"
    ) {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    const operation = operationName(body.query);
    const variables = isRecord(body.variables) ? body.variables : {};
    sent.push({
      kind: body.query.trimStart().startsWith("mutation")
        ? "mutation"
        : "query",
      operation,
      query: body.query,
      variables,
      authorization: request.headers.get("authorization"),
    });
    return Response.json(answers(operation, variables), { status: 200 });
  };
}

/** The same endpoint as a `GitHubApi`, through the CLIs' own transport. */
export function graphQlApi(answers: Answers, sent: Sent[] = []): GitHubApi {
  return gitHubApi(graphQlFetch(answers, sent), "t0k", "test");
}

/** The mutations of `sent`, as `[operation, variables]` pairs. */
export const mutations = (sent: readonly Sent[]) =>
  sent
    .filter(({ kind }) => kind === "mutation")
    .map(({ operation, variables }) => [operation, variables]);
