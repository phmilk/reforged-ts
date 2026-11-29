import { describe, expect, it } from "vitest";
import {
  coverageVerdict,
  describeGaps,
  type FetchedSpec,
  type FetchedTicket,
  type Gap,
} from "../src/spec-check.js";

const LIBRARY = "phmilk/reforged-ts";
const TEMPLATE = "phmilk/reforged-ts-template";

/** A Ticket's body as `to-tickets` writes it, with `criteria` as its checklist lines. */
const ticketBody = (...criteria: string[]) =>
  "## Parent\n\n#10\n\n## What to build\n\nThe thing.\n\n" +
  `## Acceptance criteria\n\n${criteria.join("\n")}\n`;

/** A Ticket of the library closed as completed, with no assignee. */
function ticket(
  number: number,
  body: string,
  fields: Partial<FetchedTicket> = {},
): FetchedTicket {
  return {
    repository: LIBRARY,
    number,
    state: "CLOSED",
    stateReason: "COMPLETED",
    assignees: [],
    body,
    ...fields,
  };
}

const DECISIONS =
  "## Implementation Decisions\n\n" +
  "- **The parser**, a new module:\n" +
  "  - It reads the body.\n" +
  "  - It counts the rows.\n" +
  "- **The board:**\n" +
  "  - The board is unchanged.\n";

const TESTING =
  "## Testing Decisions\n\n" +
  "- **The verdict**, with fixtures:\n" +
  "  - a fully delivered Spec;\n" +
  "\n" +
  "  Its CLI is tested for exit codes.\n";

const NOTES =
  "## Further Notes\n\n" +
  "- **Order:**\n" +
  "  1. The parser comes first.\n" +
  "\n" +
  "Amended on a day: a paragraph outside any list item.\n";

/** The Coverage table of `rows`, each `[item, ticket, criterion]`. */
const table = (...rows: string[][]) =>
  "## Coverage table\n\n" +
  "Written after the split.\n\n" +
  "| Item | Ticket | Criterion |\n| --- | --- | --- |\n" +
  rows.map((row) => `| ${row.join(" | ")} |\n`).join("");

/** Every item of the sections above, with its Ticket and criterion. */
const ROWS = [
  ["a new module", "#11", "A module that parses"],
  ["It reads the body.", "#11", "It reads the body"],
  ["It counts the rows.", "#11", "It counts the rows"],
  ["The board is unchanged.", "#11", "The board is untouched"],
  ["with fixtures", "#12", "Every verdict test"],
  ["a fully delivered Spec;", "#12", "A fully delivered Spec gives no gap"],
  ["Its CLI is tested for exit codes.", "#12", "The CLI is tested"],
  ["The parser comes first.", "#11", "It lands first"],
];

const TICKET_11 = ticket(
  11,
  ticketBody(
    "- [x] A module that parses the body.",
    "- [x] It reads the body and the sub-issues.",
    "- [x] It counts the rows of the table.",
    "- [x] The board is untouched.",
    "- [x] It lands first.",
  ),
);

const TICKET_12 = ticket(
  12,
  ticketBody(
    "- [x] Every verdict test hands the check a Spec.",
    "- [x] A fully delivered Spec gives no gap.",
    "- [x] The CLI is tested for its exit codes.",
  ),
);

/** Spec #10 of the library, its body made of `parts`, with `tickets`. */
function spec(parts: string[], tickets: FetchedTicket[]): FetchedSpec {
  return {
    repository: LIBRARY,
    number: 10,
    title: "The Spec",
    body:
      "Intro.\n\n## Problem Statement\n\n- Not an item.\n\n" +
      parts.join("\n") +
      "\n🤖 Generated with Claude Code\n\n",
    tickets,
  };
}

const DELIVERED = spec(
  [DECISIONS, TESTING, NOTES, table(...ROWS)],
  [TICKET_11, TICKET_12],
);

describe("coverageVerdict", () => {
  it("finds no gap in a fully delivered Spec", () => {
    expect(coverageVerdict(DELIVERED).gaps).toEqual([]);
  });

  it("names every item missing from the table, a paragraph inside a list item and a numbered one included", () => {
    const missing = ROWS.filter(
      ([item]) =>
        ![
          "It counts the rows.",
          "Its CLI is tested for exit codes.",
          "The parser comes first.",
        ].includes(item),
    );
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...missing)],
        [TICKET_11, TICKET_12],
      ),
    );

    expect(verdict.gaps).toEqual([
      { kind: "no-row", item: "It counts the rows." },
      { kind: "no-row", item: "Its CLI is tested for exit codes." },
      { kind: "no-row", item: "The parser comes first." },
    ]);
  });

  it("takes a quote found in several items for none of them, and names a quote found in no item", () => {
    const rows = ROWS.map((row) =>
      row[0] === "It counts the rows."
        ? ["the", row[1], row[2]]
        : row[0] === "The board is unchanged."
          ? ["The board is gone.", row[1], row[2]]
          : row,
    );
    const verdict = coverageVerdict(
      spec([DECISIONS, TESTING, NOTES, table(...rows)], [TICKET_11, TICKET_12]),
    );

    expect(verdict.gaps).toEqual([
      { kind: "no-row", item: "It counts the rows." },
      { kind: "no-row", item: "The board is unchanged." },
      { kind: "ambiguous-row", item: "the", items: 2 },
      { kind: "no-item", item: "The board is gone." },
    ]);
  });

  it("covers an item written twice, in two sections, once per row that quotes it", () => {
    const twice = (...rows: string[][]) =>
      coverageVerdict(
        spec(
          [
            DECISIONS,
            TESTING.replace(
              "  - a fully delivered Spec;\n",
              "  - a fully delivered Spec;\n  - It reads the body.\n",
            ),
            NOTES,
            table(...ROWS, ...rows),
          ],
          [TICKET_11, TICKET_12],
        ),
      );

    expect(twice().gaps).toEqual([
      { kind: "no-row", item: "It reads the body." },
    ]);
    expect(twice(["It reads the body.", "#11", "It reads"]).gaps).toEqual([]);
  });

  it("names a row whose Ticket is a sub-issue outside the Board repositories as such", () => {
    const rows = ROWS.map((row) =>
      row[0] === "The board is unchanged."
        ? [row[0], "phmilk/other#7", row[2]]
        : row,
    );
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...rows)],
        [
          TICKET_11,
          TICKET_12,
          ticket(7, TICKET_11.body, {
            repository: "phmilk/other",
            state: "OPEN",
            stateReason: null,
          }),
        ],
      ),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "outside-board",
        item: "The board is unchanged.",
        ticket: { repository: "phmilk/other", number: 7 },
      },
    ]);
    expect(verdict.tickets).toBe(2);
  });

  it("reads the first table of the section only", () => {
    const verdict = coverageVerdict(
      spec(
        [
          DECISIONS,
          TESTING,
          NOTES,
          table(...ROWS.filter(([item]) => item !== "It counts the rows.")) +
            "\nAn older table, kept for the record:\n\n" +
            "| Item | Ticket | Criterion |\n| --- | --- | --- |\n" +
            "| It counts the rows. | #11 | It counts the rows |\n",
        ],
        [TICKET_11, TICKET_12],
      ),
    );

    expect(verdict.gaps).toEqual([
      { kind: "no-row", item: "It counts the rows." },
    ]);
  });

  it("says a Spec with no Coverage table has none, instead of naming each item", () => {
    const verdict = coverageVerdict(
      spec([DECISIONS, TESTING, NOTES], [TICKET_11, TICKET_12]),
    );

    expect(verdict.gaps).toEqual([{ kind: "no-table" }]);
  });

  it("names a row whose Ticket is not a sub-issue of the Spec", () => {
    const rows = ROWS.map((row) =>
      row[0] === "The board is unchanged." ? [row[0], "#99", row[2]] : row,
    );
    const verdict = coverageVerdict(
      spec([DECISIONS, TESTING, NOTES, table(...rows)], [TICKET_11, TICKET_12]),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "not-sub-issue",
        item: "The board is unchanged.",
        ticket: { repository: LIBRARY, number: 99 },
      },
    ]);
  });

  it("counts a Ticket in the Template like one in the library, named in full", () => {
    const rows = ROWS.map((row) =>
      row[1] === "#12" ? [row[0], `${TEMPLATE}#12`, row[2]] : row,
    );
    const delivered = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...rows)],
        [TICKET_11, { ...TICKET_12, repository: TEMPLATE }],
      ),
    );
    const open = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...rows)],
        [
          TICKET_11,
          {
            ...TICKET_12,
            repository: TEMPLATE,
            state: "OPEN",
            stateReason: null,
          },
        ],
      ),
    );
    const shortForm = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...ROWS)],
        [TICKET_11, { ...TICKET_12, repository: TEMPLATE }],
      ),
    );

    expect(delivered.gaps).toEqual([]);
    expect(open.gaps).toEqual([
      {
        kind: "open",
        ticket: { repository: TEMPLATE, number: 12 },
        assignees: [],
        unchecked: 0,
      },
    ]);
    expect(shortForm.gaps.map((gap) => gap.kind)).toEqual(
      Array(3).fill("not-sub-issue"),
    );
  });

  it("names an open Ticket with the logins that hold it, counting its unchecked criteria instead of naming each", () => {
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...ROWS)],
        [
          TICKET_11,
          {
            ...TICKET_12,
            state: "OPEN",
            stateReason: null,
            assignees: ["wyller"],
            body: TICKET_12.body
              .replace("- [x] A fully", "- [ ] A fully")
              .replace("- [x] The CLI", "- [ ] The CLI"),
          },
        ],
      ),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "open",
        ticket: { repository: LIBRARY, number: 12 },
        assignees: ["wyller"],
        unchecked: 2,
      },
    ]);
  });

  it("names a Ticket closed as not planned", () => {
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...ROWS)],
        [{ ...TICKET_11, stateReason: "NOT_PLANNED" }, TICKET_12],
      ),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "not-completed",
        ticket: { repository: LIBRARY, number: 11 },
        reason: "NOT_PLANNED",
      },
    ]);
  });

  it("keeps a close reason GitHub adds later as GitHub writes it", () => {
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...ROWS)],
        [{ ...TICKET_11, stateReason: "SUPERSEDED" }, TICKET_12],
      ),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "not-completed",
        ticket: { repository: LIBRARY, number: 11 },
        reason: "SUPERSEDED",
      },
    ]);
  });

  it("names a criterion left unchecked in its Ticket", () => {
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...ROWS)],
        [
          TICKET_11,
          {
            ...TICKET_12,
            body: TICKET_12.body.replace("- [x] The CLI", "- [ ] The CLI"),
          },
        ],
      ),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "unchecked",
        ticket: { repository: LIBRARY, number: 12 },
        criterion: "The CLI is tested for its exit codes.",
      },
    ]);
  });

  it("names a row whose criterion its Ticket does not hold", () => {
    const rows = ROWS.map((row) =>
      row[0] === "It reads the body." ? [row[0], row[1], "It writes"] : row,
    );
    const verdict = coverageVerdict(
      spec([DECISIONS, TESTING, NOTES, table(...rows)], [TICKET_11, TICKET_12]),
    );

    expect(verdict.gaps).toEqual([
      {
        kind: "no-criterion",
        item: "It reads the body.",
        ticket: { repository: LIBRARY, number: 11 },
        criterion: "It writes",
      },
    ]);
  });

  it("lists every gap it finds, not only the first", () => {
    const rows = ROWS.filter(([item]) => item !== "It counts the rows.").map(
      (row) => (row[1] === "#12" ? [row[0], "#99", row[2]] : row),
    );
    const verdict = coverageVerdict(
      spec(
        [DECISIONS, TESTING, NOTES, table(...rows)],
        [
          {
            ...TICKET_11,
            state: "OPEN",
            stateReason: null,
            assignees: ["alice", "bob"],
            body: TICKET_11.body.replace("- [x] It lands", "- [ ] It lands"),
          },
          {
            ...TICKET_12,
            body: TICKET_12.body.replace("- [x] A fully", "- [ ] A fully"),
          },
        ],
      ),
    );

    expect(verdict.gaps).toEqual([
      { kind: "no-row", item: "It counts the rows." },
      ...[
        "with fixtures",
        "a fully delivered Spec;",
        "Its CLI is tested for exit codes.",
      ].map((item) => ({
        kind: "not-sub-issue",
        item,
        ticket: { repository: LIBRARY, number: 99 },
      })),
      {
        kind: "open",
        ticket: { repository: LIBRARY, number: 11 },
        assignees: ["alice", "bob"],
        unchecked: 1,
      },
      {
        kind: "unchecked",
        ticket: { repository: LIBRARY, number: 12 },
        criterion: "A fully delivered Spec gives no gap.",
      },
    ]);
  });

  it('names a "check whether…" without its Outcome: line, accepts one with it, and takes no criterion that only mentions one for one', () => {
    const checked = (outcome: string) =>
      ticket(
        13,
        ticketBody(
          "- [x] **Check whether** the token can write the Spec. If it can, it does; if not, it comments.",
          outcome,
          '- [x] The verdict names a "check whether…" without its Outcome: line.',
          "- [x] Check whether the docs agree. If they do, nothing; if not, fix them.",
          "",
          "      Outcome: they agree.",
        ),
      );
    const verdictOf = (outcome: string) =>
      coverageVerdict(
        spec(
          [DECISIONS, TESTING, NOTES, table(...ROWS)],
          [TICKET_11, TICKET_12, checked(outcome)],
        ),
      );

    expect(verdictOf("      Outcome: it can; it does.").gaps).toEqual([]);
    expect(verdictOf("").gaps).toEqual([
      {
        kind: "no-outcome",
        ticket: { repository: LIBRARY, number: 13 },
        criterion:
          "**Check whether** the token can write the Spec. If it can, it does; if not, it comments.",
      },
    ]);
  });
});

describe("describeGaps", () => {
  const SPEC = { repository: LIBRARY, number: 10 };
  const T11 = { repository: LIBRARY, number: 11 };
  const T5 = { repository: TEMPLATE, number: 5 };
  const SPLIT = " Remedy: `/split-spec 10`, a human's decision.";
  const sentence = (gap: Gap) => describeGaps(SPEC, [gap])[0];

  it("sends each gap of the Coverage table to `/split-spec`, and no other gap", () => {
    expect(
      describeGaps(SPEC, [
        { kind: "no-table" },
        { kind: "no-row", item: "It reads." },
        { kind: "no-item", item: "It sings." },
        { kind: "ambiguous-row", item: "It", items: 2 },
        { kind: "no-ticket", item: "It reads." },
        { kind: "not-sub-issue", item: "It reads.", ticket: T11 },
        { kind: "outside-board", item: "It reads.", ticket: T5 },
        {
          kind: "no-criterion",
          item: "It reads.",
          ticket: T11,
          criterion: "It writes",
        },
      ]),
    ).toEqual([
      "No Coverage table: the Spec's body has no ## Coverage table section with a table." +
        SPLIT,
      'No row for the item "It reads.".' + SPLIT,
      'The row of "It sings." quotes no item of the Spec.' + SPLIT,
      'The row of "It" quotes words found in 2 items of different texts, so it covers none.' +
        " Remedy: `/split-spec 10`, quoting enough to name one, a human's decision.",
      'The row of "It reads." names no Ticket.' + SPLIT,
      'The row of "It reads." names #11, which is not a sub-issue of the Spec.' +
        SPLIT,
      `The row of "It reads." names ${TEMPLATE}#5, a sub-issue of the Spec outside the Board repositories (${LIBRARY}, ${TEMPLATE}), so no Ticket.` +
        SPLIT,
      'The row of "It reads." quotes the criterion "It writes", which #11 does not hold.' +
        SPLIT,
    ]);
  });

  it("sends a gap of a Template Spec's Coverage table to `/split-spec` in a checkout of the Template", () => {
    expect(
      describeGaps({ repository: TEMPLATE, number: 5 }, [
        { kind: "no-row", item: "It reads." },
      ]),
    ).toEqual([
      `No row for the item "It reads.". Remedy: \`/split-spec 5\` in a checkout of ${TEMPLATE}, a human's decision.`,
    ]);
  });

  it("has an open Ticket delivered, or claimed first when nobody holds it", () => {
    expect(
      sentence({
        kind: "open",
        ticket: T11,
        assignees: ["wyller"],
        unchecked: 1,
      }),
    ).toBe(
      "#11 is open, held by @wyller, with 1 criterion unchecked." +
        " Remedy: @wyller delivers it, and the pull request that closes it merges with its criteria checked.",
    );
    expect(
      sentence({ kind: "open", ticket: T11, assignees: [], unchecked: 0 }),
    ).toBe(
      "#11 is open, held by nobody, with every criterion checked." +
        " Remedy: claim it and deliver it, and the pull request that closes it merges with its criteria checked.",
    );
  });

  it("has a Ticket closed otherwise than as completed leave the Spec's sub-issues for the Tickets that replace it", () => {
    expect(
      sentence({ kind: "not-completed", ticket: T5, reason: "NOT_PLANNED" }),
    ).toBe(
      `${TEMPLATE}#5 closed as NOT_PLANNED, not as completed.` +
        " Remedy: when other Tickets carry its work, its rows go to them and it leaves the Spec's sub-issues" +
        ' ("The coverage rule" in docs/agents/issue-tracker.md, on a Ticket whose work other Tickets carry); when none does, reopen it.',
    );
  });

  it("has a criterion of a Ticket closed as completed read against the pull request that closed it", () => {
    expect(
      sentence({ kind: "unchecked", ticket: T11, criterion: "It reads." }),
    ).toBe(
      '#11 leaves a criterion unchecked: "It reads.".' +
        " Remedy: read it against the pull request that closed #11, then check it, or reopen #11 when it does not hold.",
    );
    expect(
      sentence({
        kind: "no-outcome",
        ticket: T11,
        criterion: "Check whether it can.",
      }),
    ).toBe(
      '#11 has a "check whether…" without its Outcome: line: "Check whether it can.".' +
        " Remedy: read it against the pull request that closed #11, then write its Outcome: line, or reopen #11 when it does not hold.",
    );
  });

  it("leaves a criterion of a Ticket closed otherwise than as completed to that Ticket's own remedy", () => {
    const remedy = ` Remedy: that of ${TEMPLATE}#5, which closed not as completed: the gap goes with it.`;

    expect(
      describeGaps(SPEC, [
        { kind: "unchecked", ticket: T5, criterion: "It reads." },
        { kind: "no-outcome", ticket: T5, criterion: "Check whether it can." },
        { kind: "not-completed", ticket: T5, reason: null },
      ]).slice(0, 2),
    ).toEqual([
      `${TEMPLATE}#5 leaves a criterion unchecked: "It reads.".${remedy}`,
      `${TEMPLATE}#5 has a "check whether…" without its Outcome: line: "Check whether it can.".${remedy}`,
    ]);
  });
});
