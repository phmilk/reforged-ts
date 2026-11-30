// The convention test of the command `pnpm issues:takeable` (#1120): the
// issues outside a Spec a login may take, holds, and claims elsewhere. Two
// skills read its JSON by its fields, `ship-issues` for the issues it runs
// and `next-step` to name `/ship-issues` after a lone implement outside a
// Spec. The command is a root script, and the README's "Commands" names its
// `--json` shape as a contract with both, so a change to it changes them in
// the same pull request.
import { describe, expect, it } from "vitest";

import { proseLines, section } from "./markdown.js";
import { read } from "./repository.js";

const SHIP_ISSUES = ".claude/skills/ship-issues/SKILL.md";
const NEXT_STEP = ".claude/skills/next-step/SKILL.md";
const COMMAND = "pnpm issues:takeable --json";
const SHAPE = "{ login, takeable, waiting, held, otherClaims, skipped }";

describe("the command", () => {
  it("is a root script that Node runs from source, with no install", () => {
    const { scripts } = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    expect(scripts["issues:takeable"]).toBe(
      "node release/src/issues-takeable.ts",
    );
  });

  it("is named in the README's Commands, with its --json shape a contract with ship-issues and next-step", () => {
    const row = (section(read("README.md"), "## Commands") ?? []).find((line) =>
      line.startsWith("| `pnpm issues:takeable"),
    );
    expect(
      row,
      "the row of the command in the README's Commands",
    ).toBeDefined();
    for (const part of [
      "--json",
      SHAPE,
      "the shape `ship-issues` and `next-step` read, so a change to it changes them in the same pull request",
    ]) {
      expect(row, `the row names ${part}`).toContain(part);
    }
  });
});

describe("its readers", () => {
  it.each([
    ["ship-issues", SHIP_ISSUES],
    ["next-step", NEXT_STEP],
  ])("%s reads it with --json, by its fields, as a contract", (_, path) => {
    // The line that reads the command, from the command on: a line of
    // next-step reads spec:frontier's `takeable` before it.
    const line = proseLines(read(path)).find(
      (candidate) =>
        candidate.includes(COMMAND) && candidate.includes("is a contract"),
    );
    expect(line, `the line of ${path} that reads ${COMMAND}`).toBeDefined();
    const reading = line?.slice(line.indexOf(COMMAND)) ?? "";
    for (const field of ["`takeable`", "`waiting`"]) {
      expect(reading, `it reads ${field}`).toContain(field);
    }
    expect(reading).toMatch(
      /shape is a contract, so a change to it changes this skill in the same pull request/,
    );
  });
});

describe("next-step after a lone implement outside a Spec", () => {
  const text = read(NEXT_STEP);

  it("names /ship-issues when the command lists a takeable or waiting issue, else stops after /clear", () => {
    const steps = (section(text, "## Steps") ?? []).join("\n");
    expect(steps).toContain(
      "When it lists one, `/ship-issues` follows `/clear`",
    );
    expect(steps).toMatch(
      /An issue outside a Spec stops after `\/clear` when `pnpm issues:takeable --json` lists no issue in `takeable` or `waiting`/,
    );
  });

  it("leaves the end of /ship-spec and /ship-issues to their own report", () => {
    expect(text).toContain(
      "`/ship-spec` and `/ship-issues` end on their own report, in place of this skill",
    );
  });
});
