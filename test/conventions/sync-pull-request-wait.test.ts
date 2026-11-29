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

// "An issue in flight", which holds the stop before the work (#1117).
const FLIGHT = ".claude/skills/ship-spec/flight.md";
const TEMPLATE_TICKETS = ".claude/skills/ship-spec/template-tickets.md";
const IMPLEMENTER = ".claude/skills/ship-spec/implementer.md";
const HEADING = "## A library version not yet published";

describe('template-tickets.md, "A library version not yet published"', () => {
  const prose = section(read(TEMPLATE_TICKETS), HEADING) ?? [];
  const steps = (
    section(read(TEMPLATE_TICKETS), HEADING, { code: true }) ?? []
  ).join("\n");

  it("looks for the Template's open sync pull requests, on their sync/ branch, after npm holds the version", () => {
    expect(steps).toContain(
      "gh pr list -R phmilk/reforged-ts-template --state open --base main",
    );
    expect(steps).toContain('startswith("sync/")');
    expect(steps.indexOf("npm view <package>@<version> version")).toBeLessThan(
      steps.indexOf('startswith("sync/")'),
    );
  });

  it("reads the range the sync pull request's head gives the package", () => {
    expect(steps).toContain(
      "repos/phmilk/reforged-ts-template/contents/package.json?ref=<branch>",
    );
  });

  it("counts a sync run still going as a sync pull request, since its pull request opens when it ends", () => {
    expect(steps).toContain(
      "gh run list -R phmilk/reforged-ts-template --workflow sync.yml --branch main",
    );
  });

  it("stops the Ticket before its work, its Stopping comment naming the sync pull request", () => {
    const stop = prose.find((line) =>
      line.startsWith("- **Brought by an open sync pull request:**"),
    );
    expect(stop, "the stop's bullet").toBeDefined();
    expect(stop).toContain("names each sync pull request");
    expect(prose.join("\n")).toContain(
      "Otherwise the Ticket stops before its work",
    );
  });

  it("resumes the Ticket once the sync pull request has merged", () => {
    const resuming = prose.find((line) => line.startsWith("**Resuming it.**"));
    expect(resuming).toBeDefined();
    expect(resuming).toContain(
      "the sync pull request it waited for has merged",
    );
  });
});

describe("the implementer's step 1", () => {
  it("installs a version only when no open sync pull request brings it", () => {
    const step = lines(read(IMPLEMENTER)).find((line) =>
      line.startsWith("1. `pnpm install` in the worktree."),
    );
    expect(step).toBeDefined();
    expect(step).toContain(
      "no open sync pull request or sync run still going brings",
    );
  });
});

describe("flight.md, step 3's stop before the work", () => {
  it("names the version an open sync pull request brings", () => {
    const step = lines(read(FLIGHT)).find((line) =>
      line.includes("**A stop before the work:**"),
    );
    expect(step).toBeDefined();
    expect(step).toContain("open sync pull request");
  });
});
