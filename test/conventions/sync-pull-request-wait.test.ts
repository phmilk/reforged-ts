// The convention test of the wait on the Template's sync pull request
// (#1086): a Template Ticket that needs a published library version an open
// sync pull request brings waits for that pull request rather than install
// the version itself, since both change `package.json` and
// `pnpm-lock.yaml` and whichever merges second conflicts (Spec #970,
// phmilk/reforged-ts-template#165 left DIRTY by #167). The implementer
// installs a version only when no open sync pull request brings it.
import { describe, expect, it } from "vitest";

import { lines, section } from "./markdown.js";
import { read } from "./repository.js";

const SKILL = ".claude/skills/ship-spec/SKILL.md";
const TEMPLATE_TICKETS = ".claude/skills/ship-spec/template-tickets.md";
const IMPLEMENTER = ".claude/skills/ship-spec/implementer.md";

// The section of template-tickets.md, code blocks included.
function versionSection(): string {
  const all = lines(read(TEMPLATE_TICKETS));
  const start = all.indexOf("## A library version not yet published");
  const end = all.findIndex((line, i) => i > start && line.startsWith("## "));
  expect(start, "the section exists").toBeGreaterThan(-1);
  return all.slice(start + 1, end === -1 ? undefined : end).join("\n");
}

describe('template-tickets.md, "A library version not yet published"', () => {
  it("looks for the Template's open sync pull requests, on their sync/ branch, after npm holds the version", () => {
    const text = versionSection();
    expect(text).toContain(
      "gh pr list -R phmilk/reforged-ts-template --state open --base main",
    );
    expect(text).toContain('startswith("sync/")');
    expect(text.indexOf("npm view <package>@<version> version")).toBeLessThan(
      text.indexOf('startswith("sync/")'),
    );
  });

  it("reads the range the sync pull request's head gives the package", () => {
    expect(versionSection()).toContain(
      "repos/phmilk/reforged-ts-template/contents/package.json?ref=<branch>",
    );
  });

  it("stops the Ticket before its work, its Stopping comment naming the sync pull request", () => {
    const prose = (
      section(
        read(TEMPLATE_TICKETS),
        "## A library version not yet published",
      ) ?? []
    ).join("\n");
    expect(prose).toMatch(
      /brought by an open sync pull request[^]*stops before its work/i,
    );
    expect(prose).toContain("names each sync pull request");
  });

  it("resumes the Ticket once the sync pull request has merged", () => {
    const resuming = (
      section(
        read(TEMPLATE_TICKETS),
        "## A library version not yet published",
      ) ?? []
    ).find((line) => line.startsWith("**Resuming it.**"));
    expect(resuming).toBeDefined();
    expect(resuming).toContain("sync pull request");
    expect(resuming).toContain("merged");
  });
});

describe("the implementer's step 1", () => {
  it("installs a version only when no open sync pull request brings it", () => {
    const step = lines(read(IMPLEMENTER)).find((line) =>
      line.startsWith("1. `pnpm install` in the worktree."),
    );
    expect(step).toBeDefined();
    expect(step).toContain("no open sync pull request brings");
  });
});

describe("SKILL.md, step 5's stop before the work", () => {
  it("names the version an open sync pull request brings", () => {
    const step = lines(read(SKILL)).find((line) =>
      line.includes("**A stop before the work:**"),
    );
    expect(step).toBeDefined();
    expect(step).toContain("open sync pull request");
  });
});
