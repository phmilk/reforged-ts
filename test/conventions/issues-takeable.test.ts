// The convention test of the command `pnpm issues:takeable` (#1120): the
// issues outside a Spec a login may take, holds, and claims elsewhere. Two
// skills read its JSON by its fields, `ship-issues` for the issues it runs
// and `next-step` to name `/ship-issues` after a lone implement outside a
// Spec. The command is a root script, and the README's "Commands" names its
// `--json` shape as a contract with both, so a change to it changes them in
// the same pull request.
import { describe, expect, it } from "vitest";

import { section } from "./markdown.js";
import { read } from "./repository.js";

const SHIP_ISSUES = ".claude/skills/ship-issues/SKILL.md";
const NEXT_STEP = ".claude/skills/next-step/SKILL.md";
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
    ["ship-issues", SHIP_ISSUES, "pnpm issues:takeable --json"],
    ["next-step", NEXT_STEP, "pnpm issues:takeable --json"],
  ])(
    "%s reads it with --json, by its fields, as a contract",
    (_, path, command) => {
      const text = read(path);
      expect(text).toContain(command);
      expect(text).toContain("`takeable`");
      expect(text).toContain("`waiting`");
      expect(text).toMatch(
        /its shape is a contract, so a change to it changes this skill in the same pull request/i,
      );
    },
  );
});

describe("next-step after a lone implement outside a Spec", () => {
  const text = read(NEXT_STEP);

  it("names /ship-issues when the command lists a takeable or waiting issue, else stops after /clear", () => {
    const steps = (section(text, "## Steps") ?? []).join("\n");
    expect(steps).toContain("`/ship-issues`");
    expect(steps).toMatch(
      /An issue outside a Spec stops after `\/clear` when `pnpm issues:takeable --json` lists no issue in `takeable` or `waiting`/,
    );
  });

  it("does not run after /ship-spec or /ship-issues, which end on their own report", () => {
    expect(text).toMatch(
      /not after `\/ship-spec` or `\/ship-issues`, which end on their own report/,
    );
  });
});
