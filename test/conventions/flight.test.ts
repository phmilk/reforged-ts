// The convention test of "An issue in flight" (#1117): what one issue needs
// from its Claim to its end lives in one file of `ship-spec`'s folder,
// `flight.md`, which `ship-spec` reads for each Ticket (and `ship-issues`
// for each issue outside a Spec), and the implementer's prompts are one
// prompt and one fix-only prompt, filled in with the item. It fails when:
//
// - `flight.md` loses an input or an end of its interface, or a section it
//   holds, or no longer starts a worktree from a triage's branch (#1118);
// - a section moved into `flight.md` is written again in `ship-spec`'s or
//   `ship-issues`' SKILL.md, or either loses its link to `flight.md`, or
//   `ship-spec`'s loses what it keeps;
// - `implementer.md` holds more or fewer than two prompts, loses one of the
//   two items, no longer stops at an Open decision with its options, or no
//   longer has an answer written under "Decided by the Collaborator".
import { describe, expect, it } from "vitest";

import { headings, lines, section } from "./markdown.js";
import { read } from "./repository.js";

const folder = ".claude/skills/ship-spec";
const flight = read(`${folder}/flight.md`);
const skill = read(`${folder}/SKILL.md`);
const implementer = read(`${folder}/implementer.md`);

// The sections "An issue in flight" holds, moved from ship-spec's SKILL.md.
const moved = [
  "Where a human is needed",
  "Probe issues",
  "Stopping",
  "Removing a worktree",
  "A red CI",
  "Merge conflicts",
  "The check lock",
];

// The fenced `text` blocks of a Markdown text, each as its lines.
function textBlocks(text: string): string[][] {
  const blocks: string[][] = [];
  let current: string[] | undefined;
  for (const line of lines(text)) {
    if (current === undefined && line === "```text") current = [];
    else if (current !== undefined && line === "```") {
      blocks.push(current);
      current = undefined;
    } else current?.push(line);
  }
  return blocks;
}

describe('flight.md, "An issue in flight"', () => {
  const interfaceText = (section(flight, "## Its interface") ?? []).join("\n");

  it("is titled An issue in flight", () => {
    expect(lines(flight)[0]).toBe("# An issue in flight");
  });

  it.each([
    ["the issue", "**The issue**"],
    ["its Spec, or none", "**Its Spec**"],
    ["the base", "**The base**"],
    ["Probe issues taken or left out", "**Probe issues**"],
    ["the check lock's absolute path", "**The check lock**"],
    ["the skill's name", "**The skill**"],
  ])("takes %s", (_, text) => {
    expect(interfaceText).toContain(text);
  });

  it.each([
    ["merged", "**Merged:**"],
    [
      "stopped, with its Stopping comment",
      '**Stopped:** its "Stopping" comment',
    ],
    ["an Open decision handed back with its options", "**An Open decision**"],
  ])("ends %s", (_, text) => {
    expect(interfaceText).toContain(text);
  });

  it("has ship-spec stop the Ticket on an Open decision, and ship-issues ask it", () => {
    const end = lines(interfaceText).find((line) =>
      line.includes("**An Open decision**"),
    );
    expect(end).toContain("`ship-spec` stops the Ticket");
    expect(end).toContain("`ship-issues` asks it");
  });

  it("is run by ship-spec and ship-issues, the skill's name in the lock's holder", () => {
    const skillInput = lines(interfaceText).find((line) =>
      line.includes("**The skill**"),
    );
    expect(skillInput).toContain("`ship-spec`");
    expect(skillInput).toContain("`ship-issues`");
  });

  // A triage may leave a branch for the issue, a Probe's among them: the
  // implement starts from it (#1096, #1118).
  it("starts every issue's worktree from a triage's remote branch with no open pull request, merged with the base, and asks which of several", () => {
    const steps = (section(flight, "## Steps") ?? []).join("\n");
    expect(steps).toContain(
      "git ls-remote --heads origin 'refs/heads/*/<n>-*'",
    );
    expect(steps).toContain("--state open");
    expect(steps).toContain(
      "git -C .claude/worktrees/<n> merge --no-edit origin/<base>",
    );
    expect(steps).toMatch(/more than one[^.]*an Open decision/i);
  });

  it("claims a Ticket with its Spec in one command, an issue outside a Spec alone, read back for a second login", () => {
    const steps = (section(flight, "## Steps") ?? []).join("\n");
    expect(steps).toContain("gh issue edit <n> <spec> --add-assignee @me");
    expect(steps).toContain("gh issue edit <n> -R <repo> --add-assignee @me");
    expect(steps).toContain("a second login");
  });

  it.each(moved)("holds %s", (heading) => {
    expect(headings(flight, "##")).toContain(heading);
  });

  it("reads template-tickets.md and known-flakes.md beside it", () => {
    expect(flight).toContain("](template-tickets.md");
    expect(flight).toContain("](known-flakes.md)");
  });
});

describe("ship-issues' SKILL.md", () => {
  const issues = read(".claude/skills/ship-issues/SKILL.md");

  it.each(moved)("writes no %s, which flight.md holds", (heading) => {
    expect(headings(issues, "##")).not.toContain(heading);
  });

  it("reads flight.md for each issue", () => {
    expect(issues).toContain("](../ship-spec/flight.md)");
  });
});

describe("ship-spec's SKILL.md", () => {
  it.each(moved)("no longer writes %s, which flight.md holds", (heading) => {
    expect(headings(skill, "##")).not.toContain(heading);
  });

  it.each(["Pointers only", "Steps", "The end comment", "Three in flight"])(
    "keeps %s",
    (heading) => {
      expect(headings(skill, "##")).toContain(heading);
    },
  );

  it("reads flight.md for each Ticket", () => {
    expect(skill).toContain("](flight.md)");
  });
});

describe("template-tickets.md", () => {
  const text = read(`${folder}/template-tickets.md`);

  it("claims the Spec only for a Ticket, and stops a Template issue outside a Spec as a Template Ticket", () => {
    const claim = (section(text, "## Its Claim") ?? []).join("\n");
    expect(claim).toContain(
      "gh issue edit <n> -R phmilk/reforged-ts-template --add-assignee @me",
    );
    expect(lines(text).slice(0, 4).join("\n")).toContain("outside a Spec");
  });
});

describe("implementer.md", () => {
  const blocks = textBlocks(implementer);
  const [prompt = [], fixOnly = []] = blocks;
  const intro = lines(implementer)
    .slice(0, lines(implementer).indexOf("```text"))
    .join("\n");

  it("holds one prompt and one fix-only prompt", () => {
    expect(blocks).toHaveLength(2);
    expect(prompt[0]).toMatch(/^You are the implementer of <item>\./);
    expect(fixOnly[0]).toMatch(/^You fix the red CI of .* for <item>/);
  });

  it("fills the item in with a Ticket of its Spec, or an issue outside a Spec", () => {
    expect(intro).toContain(
      "Ticket #<n> of <repo>, a Ticket of the Spec phmilk/reforged-ts#<spec>",
    );
    expect(intro).toContain("issue #<n> of <repo>, outside a Spec");
    expect(intro).toContain('then the sections of the Spec its "Parent" names');
    expect(intro).toContain("and its comments, its agent brief");
  });

  it("has the implementer of either item stop at an Open decision and report its options", () => {
    const stop = prompt.find((line) =>
      line.startsWith("Stop and report, without guessing, at:"),
    );
    expect(stop).toContain("an Open decision");
    expect(stop).toContain("report its options");
  });

  it("gives both prompts the lock's holder, the skill's name with the issue", () => {
    for (const block of [prompt, fixOnly]) {
      expect(
        block.filter((line) => line.includes("under the check lock `<lock>`")),
      ).toEqual([expect.stringContaining("its holder `<skill> <repo>#<n>`")]);
    }
    expect(intro).toContain("`<skill>` the name of the skill");
  });

  // ship-issues asks an Open decision and continues the same implementer
  // with the answer, which the pull request's body keeps (#1115, #1118).
  it("has an implementer continued with an answer write it under Decided by the Collaborator through /ship-branch", () => {
    const answer = lines(implementer).find((line) =>
      line.includes("with the Collaborator's answer"),
    );
    expect(answer).toContain('"Decided by the Collaborator"');
    expect(answer).toContain("`/ship-branch`");
  });
});
