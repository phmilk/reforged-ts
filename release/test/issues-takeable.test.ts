import { describe, expect, it } from "vitest";
import { LABELS } from "../src/repo-settings.js";
import {
  READY_LABEL,
  takeableQuery,
  TICKET_LABEL,
  TRIAGE_LABELS,
  type FetchedIssue,
  type TrackerRead,
} from "../src/issues-takeable.js";

const LIBRARY = "phmilk/reforged-ts";
const TEMPLATE = "phmilk/reforged-ts-template";

/**
 * An open issue of the library, takeable: labelled `ready-for-agent`, no
 * assignee, no parent, no blocker, opened by a person on the day `number`
 * of November 2026.
 */
function issue(number: number, fields: Partial<FetchedIssue> = {}) {
  return {
    repository: LIBRARY,
    number,
    title: `Issue ${String(number)}`,
    state: "OPEN",
    createdAt: `2026-11-${String(10 + (number % 20)).padStart(2, "0")}T00:00:00Z`,
    labels: ["ready-for-agent"],
    assignees: [],
    bot: false,
    parent: null,
    blockers: [],
    bodyBlockers: [],
    pullRequests: [],
    ...fields,
  } satisfies FetchedIssue;
}

/** What `main` read for @alice: `issues`, and the numbers given, if any. */
function read(
  issues: FetchedIssue[],
  given: TrackerRead["given"] = null,
): TrackerRead {
  return { login: "alice", given, issues };
}

/** The `repository#number` of each issue of a list. */
const refs = (list: readonly { repository: string; number: number }[]) =>
  list.map(({ repository, number }) => `${repository}#${String(number)}`);

describe("takeableQuery", () => {
  it("takes an open, unassigned ready-for-agent issue outside a Spec, with what an Agent reads of it", () => {
    const answer = takeableQuery(read([issue(1)]));

    expect(answer).toEqual({
      login: "alice",
      takeable: [
        {
          repository: LIBRARY,
          number: 1,
          title: "Issue 1",
          labels: ["ready-for-agent"],
          assignees: [],
          createdAt: "2026-11-11T00:00:00Z",
        },
      ],
      waiting: [],
      held: [],
      otherClaims: [],
      skipped: [],
    });
    expect(Object.keys(answer)).toEqual([
      "login",
      "takeable",
      "waiting",
      "held",
      "otherClaims",
      "skipped",
    ]);
  });

  it("skips each issue given that fails the rule, with every reason it fails", () => {
    const given = [
      issue(2, { state: "CLOSED" }),
      issue(3, { labels: ["ready-for-human"] }),
      issue(4, { labels: ["ready-for-agent", "spec"] }),
      issue(5, {
        labels: ["ready-for-agent", "ticket"],
        parent: { repository: LIBRARY, number: 4, spec: true },
      }),
      issue(6, { parent: { repository: TEMPLATE, number: 9, spec: false } }),
      issue(7, { assignees: ["bob", "carol"] }),
      issue(8, { bot: true }),
      issue(9, { labels: ["ready-for-agent", "wayfinder:map"] }),
    ];

    const answer = takeableQuery(read(given, given));

    expect(answer.takeable).toEqual([]);
    expect(answer.waiting).toEqual([]);
    expect(
      answer.skipped.map(({ number, reason, detail }) => [
        number,
        reason,
        detail,
      ]),
    ).toEqual([
      [2, "not-takeable", "Not takeable: closed."],
      [3, "not-takeable", "Not takeable: not labelled ready-for-agent."],
      [4, "not-takeable", "Not takeable: a Spec."],
      [5, "not-takeable", "Not takeable: a Ticket, a sub-issue of #4."],
      [6, "not-takeable", `Not takeable: a sub-issue of ${TEMPLATE}#9.`],
      [7, "not-takeable", "Not takeable: assigned to @bob and @carol."],
      [8, "not-takeable", "Not takeable: opened by a bot."],
      [9, "not-takeable", "Not takeable: labelled wayfinder:map."],
    ]);
    expect(answer.skipped[0]).toEqual({
      repository: LIBRARY,
      number: 2,
      title: "Issue 2",
      reason: "not-takeable",
      detail: "Not takeable: closed.",
      blockedBy: [],
      command: null,
    });
  });

  it("with no number given, skips only the ready-for-agent issues outside a Spec, of both Board repositories", () => {
    const answer = takeableQuery(
      read([
        issue(1),
        issue(2, { repository: TEMPLATE }),
        issue(3, { labels: ["ready-for-agent", "spec"] }),
        issue(4, { labels: ["ready-for-agent", "ticket"] }),
        issue(5, { parent: { repository: LIBRARY, number: 3, spec: true } }),
        issue(6, { assignees: ["bob"] }),
        issue(7, { repository: TEMPLATE, bot: true }),
        issue(8, { labels: ["ready-for-agent", "wayfinder:ticket"] }),
      ]),
    );

    expect(refs(answer.takeable)).toEqual([`${LIBRARY}#1`, `${TEMPLATE}#2`]);
    expect(
      answer.skipped.map(({ repository, number, detail }) => [
        repository,
        number,
        detail,
      ]),
    ).toEqual([
      [LIBRARY, 6, "Not takeable: assigned to @bob."],
      [TEMPLATE, 7, "Not takeable: opened by a bot."],
      [LIBRARY, 8, "Not takeable: labelled wayfinder:ticket."],
    ]);
  });

  describe("blockers", () => {
    /** A native edge to `number` of `repository`, open unless said. */
    const on = (
      number: number,
      repository = LIBRARY,
      state: "OPEN" | "CLOSED" = "OPEN",
    ) => ({ repository, number, state });

    it("takes an issue whose native blockers are all closed", () => {
      const answer = takeableQuery(
        read([issue(1, { blockers: [on(40, LIBRARY, "CLOSED")] })]),
      );

      expect(refs(answer.takeable)).toEqual([`${LIBRARY}#1`]);
    });

    it("has an issue wait on open blockers of the same answer, through a chain and across the Board repositories, each with its open blockers", () => {
      const answer = takeableQuery(
        read([
          issue(1, { blockers: [on(2, TEMPLATE)] }),
          issue(2, { repository: TEMPLATE, blockers: [on(3)] }),
          issue(3),
        ]),
      );

      expect(refs(answer.takeable)).toEqual([`${LIBRARY}#3`]);
      expect(answer.waiting).toEqual([
        {
          repository: TEMPLATE,
          number: 2,
          title: "Issue 2",
          labels: ["ready-for-agent"],
          assignees: [],
          createdAt: "2026-11-12T00:00:00Z",
          blockedBy: [{ repository: LIBRARY, number: 3 }],
        },
        {
          repository: LIBRARY,
          number: 1,
          title: "Issue 1",
          labels: ["ready-for-agent"],
          assignees: [],
          createdAt: "2026-11-11T00:00:00Z",
          blockedBy: [{ repository: TEMPLATE, number: 2 }],
        },
      ]);
      expect(answer.skipped).toEqual([]);
    });

    it("skips an issue with an open blocker outside the answer, naming it, and what waits on it", () => {
      const answer = takeableQuery(
        read([
          issue(1, { blockers: [on(40), on(41, LIBRARY, "CLOSED")] }),
          issue(2, { blockers: [on(1)] }),
          issue(3, { blockers: [on(4), on(5, TEMPLATE)] }),
          // Blocked by each other: neither is ever takeable.
          issue(4, { blockers: [on(3)] }),
        ]),
      );

      expect(answer.takeable).toEqual([]);
      expect(answer.waiting).toEqual([]);
      expect(answer.skipped).toEqual([
        {
          repository: LIBRARY,
          number: 1,
          title: "Issue 1",
          reason: "blocked-outside",
          detail:
            "Blocked by #40, open and neither takeable nor waiting in this answer.",
          blockedBy: [{ repository: LIBRARY, number: 40 }],
          command: null,
        },
        {
          repository: LIBRARY,
          number: 2,
          title: "Issue 2",
          reason: "blocked-outside",
          detail:
            "Blocked by #1, open and neither takeable nor waiting in this answer.",
          blockedBy: [{ repository: LIBRARY, number: 1 }],
          command: null,
        },
        {
          repository: LIBRARY,
          number: 3,
          title: "Issue 3",
          reason: "blocked-outside",
          detail: `Blocked by #4 and ${TEMPLATE}#5, open and neither takeable nor waiting in this answer.`,
          blockedBy: [
            { repository: LIBRARY, number: 4 },
            { repository: TEMPLATE, number: 5 },
          ],
          command: null,
        },
        {
          repository: LIBRARY,
          number: 4,
          title: "Issue 4",
          reason: "blocked-outside",
          detail:
            "Blocked by #3, open and neither takeable nor waiting in this answer.",
          blockedBy: [{ repository: LIBRARY, number: 3 }],
          command: null,
        },
      ]);
    });

    it("with numbers given, counts only the given issues as the answer", () => {
      const blocker = issue(1);
      const blocked = issue(2, { blockers: [on(1)] });

      expect(
        takeableQuery(read([blocker, blocked], [blocked])).skipped.map(
          ({ number, reason }) => [number, reason],
        ),
      ).toEqual([[2, "blocked-outside"]]);
      expect(
        refs(
          takeableQuery(read([blocker, blocked], [blocked, blocker])).waiting,
        ),
      ).toEqual([`${LIBRARY}#2`]);
    });

    it("names the open blockers of an issue that fails the rule on something else too", () => {
      const answer = takeableQuery(
        read([issue(1, { assignees: ["bob"], blockers: [on(40)] })]),
      );

      expect(answer.skipped).toEqual([
        {
          repository: LIBRARY,
          number: 1,
          title: "Issue 1",
          reason: "not-takeable",
          detail: "Not takeable: assigned to @bob.",
          blockedBy: [{ repository: LIBRARY, number: 40 }],
          command: null,
        },
      ]);
    });
  });

  describe("order", () => {
    /** An open native edge to `number` of the library. */
    const on = (number: number) => ({
      repository: LIBRARY,
      number,
      state: "OPEN" as const,
    });

    it("with no number given, puts both repositories in one list, oldest first, any blocker before what it blocks", () => {
      const answer = takeableQuery(
        read([
          issue(5, { createdAt: "2026-11-05T00:00:00Z" }),
          issue(1, {
            repository: TEMPLATE,
            createdAt: "2026-11-01T00:00:00Z",
            blockers: [on(6)],
          }),
          issue(6, { createdAt: "2026-11-06T00:00:00Z" }),
          issue(2, {
            repository: TEMPLATE,
            createdAt: "2026-11-02T00:00:00Z",
          }),
          issue(3, { createdAt: "2026-11-03T00:00:00Z", bot: true }),
        ]),
      );

      expect(refs(answer.takeable)).toEqual([
        `${TEMPLATE}#2`,
        `${LIBRARY}#5`,
        `${LIBRARY}#6`,
      ]);
      expect(refs(answer.waiting)).toEqual([`${TEMPLATE}#1`]);
      expect(refs(answer.skipped)).toEqual([`${LIBRARY}#3`]);
    });

    it("with numbers given, keeps their order, what a listed blocker blocks kept after it", () => {
      const issues = [
        issue(1),
        issue(2, { blockers: [on(4)] }),
        issue(3, { bot: true }),
        issue(4),
        issue(5),
      ];

      const answer = takeableQuery(
        read(issues, [
          { repository: LIBRARY, number: 5 },
          { repository: LIBRARY, number: 3 },
          { repository: LIBRARY, number: 2 },
          { repository: LIBRARY, number: 1 },
          { repository: LIBRARY, number: 4 },
          { repository: LIBRARY, number: 5 },
        ]),
      );

      expect(refs(answer.takeable)).toEqual([
        `${LIBRARY}#5`,
        `${LIBRARY}#1`,
        `${LIBRARY}#4`,
      ]);
      expect(refs(answer.waiting)).toEqual([`${LIBRARY}#2`]);
      expect(refs(answer.skipped)).toEqual([`${LIBRARY}#3`]);
    });
  });

  describe("a tracker error", () => {
    /** An issue a body's "Blocked by" line names, open unless said. */
    const named = (
      number: number,
      databaseId: string,
      {
        repository = LIBRARY,
        state = "OPEN",
      }: { repository?: string; state?: "OPEN" | "CLOSED" } = {},
    ) => ({ repository, number, state, databaseId });

    it("skips an issue whose body names an open blocker with no native edge, with the command that wires it", () => {
      const answer = takeableQuery(
        read([
          issue(1061, {
            bodyBlockers: [named(1059, "6652203001")],
          }),
        ]),
      );

      expect(answer.takeable).toEqual([]);
      expect(answer.skipped).toEqual([
        {
          repository: LIBRARY,
          number: 1061,
          title: "Issue 1061",
          reason: "tracker-error",
          detail:
            'Its body\'s "Blocked by" line names #1059, open, with no native edge: wire it with the command, then run again.',
          blockedBy: [{ repository: LIBRARY, number: 1059 }],
          command: `gh api --method POST repos/${LIBRARY}/issues/1061/dependencies/blocked_by -F issue_id=6652203001`,
        },
      ]);
    });

    it("wires every missing edge of a Template issue in one command, its native blockers named too", () => {
      const answer = takeableQuery(
        read([
          issue(7, {
            repository: TEMPLATE,
            blockers: [{ repository: LIBRARY, number: 40, state: "OPEN" }],
            bodyBlockers: [
              named(40, "400"),
              named(8, "800", { repository: TEMPLATE }),
              named(41, "410"),
            ],
          }),
        ]),
      );

      expect(answer.skipped).toEqual([
        {
          repository: TEMPLATE,
          number: 7,
          title: "Issue 7",
          reason: "tracker-error",
          detail: `Its body's "Blocked by" line names #8 and ${LIBRARY}#41, open, with no native edge: wire them with the command, then run again.`,
          blockedBy: [
            { repository: LIBRARY, number: 40 },
            { repository: TEMPLATE, number: 8 },
            { repository: LIBRARY, number: 41 },
          ],
          command:
            `gh api --method POST repos/${TEMPLATE}/issues/7/dependencies/blocked_by -F issue_id=800` +
            ` && gh api --method POST repos/${TEMPLATE}/issues/7/dependencies/blocked_by -F issue_id=410`,
        },
      ]);
    });

    it("is none when the body's blocker is closed or wired natively", () => {
      const answer = takeableQuery(
        read([
          issue(1, { bodyBlockers: [named(40, "400", { state: "CLOSED" })] }),
          issue(2, {
            blockers: [{ repository: LIBRARY, number: 1, state: "OPEN" }],
            bodyBlockers: [named(1, "100")],
          }),
        ]),
      );

      expect(refs(answer.takeable)).toEqual([`${LIBRARY}#1`]);
      expect(refs(answer.waiting)).toEqual([`${LIBRARY}#2`]);
      expect(answer.skipped).toEqual([]);
    });

    it("gives way to a failure of the rule", () => {
      const answer = takeableQuery(
        read([issue(1, { bot: true, bodyBlockers: [named(40, "400")] })]),
      );

      expect(
        answer.skipped.map(({ reason, command }) => [reason, command]),
      ).toEqual([["not-takeable", null]]);
    });
  });

  describe("the login's Claims", () => {
    const SPEC = { repository: LIBRARY, number: 100, spec: true };

    it("holds each open issue outside a Spec assigned to the login, oldest first, with its open Closing pull requests into master and into next", () => {
      const answer = takeableQuery(
        read([
          issue(3, {
            repository: TEMPLATE,
            labels: [],
            assignees: ["alice"],
            createdAt: "2026-11-03T00:00:00Z",
          }),
          issue(1, {
            assignees: ["bob", "alice"],
            createdAt: "2026-11-01T00:00:00Z",
            pullRequests: [
              { repository: LIBRARY, number: 40 },
              { repository: LIBRARY, number: 41 },
            ],
          }),
          issue(2, { assignees: ["bob"] }),
          issue(4, { state: "CLOSED", assignees: ["alice"] }),
        ]),
      );

      expect(answer.held).toEqual([
        {
          repository: LIBRARY,
          number: 1,
          title: "Issue 1",
          labels: ["ready-for-agent"],
          assignees: ["bob", "alice"],
          createdAt: "2026-11-01T00:00:00Z",
          pullRequests: [
            { repository: LIBRARY, number: 40 },
            { repository: LIBRARY, number: 41 },
          ],
        },
        {
          repository: TEMPLATE,
          number: 3,
          title: "Issue 3",
          labels: [],
          assignees: ["alice"],
          createdAt: "2026-11-03T00:00:00Z",
          pullRequests: [],
        },
      ]);
      // In held, not skipped too; another login's is skipped.
      expect(refs(answer.skipped)).toEqual([`${LIBRARY}#2`]);
      expect(answer.otherClaims).toEqual([]);
    });

    it("lists the login's other Claims, a Ticket naming its Spec, and leaves out a Spec", () => {
      const answer = takeableQuery(
        read([
          issue(5, {
            labels: ["ready-for-agent", "ticket"],
            assignees: ["alice"],
            parent: SPEC,
          }),
          issue(6, {
            repository: TEMPLATE,
            labels: [],
            assignees: ["alice"],
            parent: { repository: LIBRARY, number: 90, spec: false },
          }),
          issue(100, { labels: ["spec"], assignees: ["alice"] }),
          issue(7, { labels: ["ticket"], assignees: ["bob"], parent: SPEC }),
        ]),
      );

      expect(answer.otherClaims).toEqual([
        {
          repository: LIBRARY,
          number: 5,
          title: "Issue 5",
          labels: ["ready-for-agent", "ticket"],
          assignees: ["alice"],
          createdAt: "2026-11-15T00:00:00Z",
          spec: { repository: LIBRARY, number: 100 },
        },
        {
          repository: TEMPLATE,
          number: 6,
          title: "Issue 6",
          labels: [],
          assignees: ["alice"],
          createdAt: "2026-11-16T00:00:00Z",
          spec: null,
        },
      ]);
      expect(answer.held).toEqual([]);
      expect(answer.takeable).toEqual([]);
      expect(answer.skipped).toEqual([]);
    });

    it("leaves a triage Claim out of every list, given or not", () => {
      const issues = [
        issue(1, {
          labels: ["ready-for-agent", "needs-triage"],
          assignees: ["alice"],
        }),
        issue(2, { labels: ["needs-info"], assignees: ["alice"] }),
        issue(3, {
          labels: ["ready-for-agent", "needs-info"],
          assignees: ["bob"],
        }),
      ];
      const none = {
        login: "alice",
        takeable: [],
        waiting: [],
        held: [],
        otherClaims: [],
        skipped: [],
      };

      expect(takeableQuery(read(issues))).toEqual(none);
      expect(takeableQuery(read(issues, issues))).toEqual(none);
    });

    it("with numbers given, still lists every Claim of the login, and skips none of them", () => {
      const held = issue(1, { assignees: ["alice"] });
      const ticket = issue(2, {
        labels: ["ticket"],
        assignees: ["alice"],
        parent: SPEC,
      });
      const other = issue(3);

      const answer = takeableQuery(read([held, ticket, other], [held, ticket]));

      expect(refs(answer.held)).toEqual([`${LIBRARY}#1`]);
      expect(refs(answer.otherClaims)).toEqual([`${LIBRARY}#2`]);
      expect(answer.takeable).toEqual([]);
      expect(answer.skipped).toEqual([]);
    });
  });
});

describe("the labels", () => {
  it("are among those repo-settings applies, which the script copies since it imports nothing of them", () => {
    expect(LABELS.map(({ name }) => name)).toEqual(
      expect.arrayContaining([READY_LABEL, TICKET_LABEL, ...TRIAGE_LABELS]),
    );
  });
});
