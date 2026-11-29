// The check lock (#1114): the full `pnpm check` of every worktree of a
// `ship-spec` or `ship-issues` run takes one lock, the folder
// `pnpm-check.lock` in the library clone's common git folder, so that two
// full checks never run at once in one clone. Every command of the lock in
// the skills and the docs names that folder by its absolute path, never one
// in a worktree's own git folder; the lock's old name,
// `ship-spec-check.lock`, is named only by a stale-lock step that removes
// its leftover, older than two hours.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lines } from "./markdown.js";
import { folderFiles, read, root } from "./repository.js";

// The lock's folder name.
const name = "pnpm-check.lock";

// The lock, as a command names it: the folder in the common git folder, by
// its absolute path.
const lock = `"$(git rev-parse --path-format=absolute --git-common-dir)/${name}"`;

// The lock's old name, which only the removal of its leftover names.
const leftover = "ship-spec-check.lock";

// This file, which names the old name to check it.
const self = "test/conventions/check-lock.test.ts";

// A line of a text, with its number from 1.
interface Line {
  number: number;
  text: string;
}

// The commands of a Markdown text, each with its line: every line of a
// fenced code block, and every code span with more than one word.
function markdownCommands(text: string): Line[] {
  let fenced = false;
  return lines(text).flatMap((line, index) => {
    const number = index + 1;
    if (line.trimStart().startsWith("```")) {
      fenced = !fenced;
      return [];
    }
    if (fenced) return [{ number, text: line }];
    return [...line.matchAll(/`([^`]+)`/g)]
      .map(([, code = ""]) => code)
      .filter((code) => /\S\s+\S/.test(code))
      .map((code) => ({ number, text: code }));
  });
}

// The commands of a file: a Markdown file's code, every line of any other.
function commands(file: string, text: string): Line[] {
  return file.endsWith(".md")
    ? markdownCommands(text)
    : lines(text).map((line, index) => ({ number: index + 1, text: line }));
}

// The `.lock` folders a command names (`pnpm-lock.yaml` and
// `shared.lock.json` are files, not folders).
function lockFolders(command: string): string[] {
  return [...command.matchAll(/[\w-]+\.lock(?![\w.])/g)].map(
    ([folder]) => folder,
  );
}

// Whether every `pnpm-check.lock` a command names is the lock in the common
// git folder, by its absolute path.
function namesOnlyTheLock(command: string): boolean {
  const count = (part: string) => command.split(part).length - 1;
  return (
    lockFolders(command).every((folder) => folder === name) &&
    count(name) === count(lock)
  );
}

// Whether a command removes the leftover of the old lock, found by `find`
// once it is older than two hours.
function removesLeftover(command: string): boolean {
  return /\bfind "[^"]*\/ship-spec-check\.lock" -maxdepth 0 -mmin \+120 -exec rm -rf \{\} \+/.test(
    command,
  );
}

// The commands of a file that name a `.lock` folder other than the lock,
// the removal of the leftover aside.
function strayLockCommands(file: string, text: string): Line[] {
  return commands(file, text).filter(
    ({ text: command }) =>
      !removesLeftover(command) && !namesOnlyTheLock(command),
  );
}

// Whether a line naming the old lock is a stale-lock step that removes its
// leftover: a list item about the stale lock with a command that removes it.
function isLeftoverStep(line: string): boolean {
  return (
    /^\s*(?:\d+\.|-)\s/.test(line) &&
    /stale lock/i.test(line) &&
    markdownCommands(line).some(({ text: command }) => removesLeftover(command))
  );
}

// The files of the skills and the docs, by their path from the root.
function skillAndDocFiles(): string[] {
  return [".claude/skills", "docs"].flatMap((folder) =>
    folderFiles(join(root, folder))
      .filter((file) => /\.(?:md|sh|mjs|cjs|js|ts)$/.test(file))
      .map((file) => `${folder}/${file}`),
  );
}

// The lines of the repository's files, committed or new and never ignored,
// that name the old lock, as `<path>:<line>:<text>`, this file aside.
function leftoverMentions(): string[] {
  const result = spawnSync(
    "git",
    ["grep", "--untracked", "-I", "-n", "-F", "-e", leftover],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status === 1) return [];
  if (result.status !== 0) throw new Error(result.stderr);
  return lines(result.stdout).filter(
    (line) => line !== "" && !line.startsWith(`${self}:`),
  );
}

// A command as a skill writes it: in a code span when the line has one,
// else in a fenced block.
function asMarkdown(line: string): string {
  return line.includes("`")
    ? `before\n${line}\nafter`
    : `before\n\`\`\`sh\n${line}\n\`\`\`\nafter`;
}

describe("a command of the check lock", () => {
  it.each([
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock"',
    'lock="$(git rev-parse --path-format=absolute --git-dir)/pnpm-check.lock"',
    'lock="$(git rev-parse --git-common-dir)/pnpm-check.lock"',
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/check.lock"',
    'mkdir "$(git rev-parse --path-format=absolute --git-common-dir)/../pnpm-check.lock"',
    "run `mkdir .git/pnpm-check.lock` first",
    'mkdir "$lock" "$(git rev-parse --path-format=absolute --git-common-dir)/other.lock"',
    'rm -rf "$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock"',
  ])("is stray in %s", (line) => {
    expect(strayLockCommands("SKILL.md", asMarkdown(line))).not.toEqual([]);
  });

  it.each([
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/pnpm-check.lock"',
    'timeout 100 sh -c \'until mkdir "$1" 2>/dev/null; do sleep 10; done\' _ "$lock"',
    'echo "ship-spec <repo>#<ticket>" > "$lock/holder"',
    "the lock is the folder `pnpm-check.lock`, and `pnpm-lock.yaml` is a file",
    "`pnpm skills:copy` reads `.claude/shared.lock.json`",
    'remove `find "$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} + 2>/dev/null`',
  ])("is not stray in %s", (line) => {
    expect(strayLockCommands("SKILL.md", asMarkdown(line))).toEqual([]);
  });

  it("is a line of a script, outside Markdown", () => {
    expect(
      strayLockCommands(
        "template.sh",
        'echo done\nmkdir "$(git rev-parse --git-dir)/pnpm-check.lock"\n',
      ),
    ).toEqual([
      {
        number: 2,
        text: 'mkdir "$(git rev-parse --git-dir)/pnpm-check.lock"',
      },
    ]);
  });

  it("is never stray in a skill or doc", () => {
    const files = skillAndDocFiles();
    expect(files).toEqual(
      expect.arrayContaining([
        ".claude/skills/ship-spec/SKILL.md",
        "docs/agents/development-loop.md",
      ]),
    );
    const skill = ".claude/skills/ship-spec/SKILL.md";
    expect(
      commands(skill, read(skill)).some(({ text }) => text.includes(lock)),
      "ship-spec's SKILL.md names the lock in a command",
    ).toBe(true);
    expect(
      files.flatMap((file) =>
        strayLockCommands(file, read(file)).map(
          ({ number, text }) => `${file}:${String(number)}: ${text.trim()}`,
        ),
      ),
    ).toEqual([]);
  });
});

describe("the old lock, ship-spec-check.lock", () => {
  it.each([
    '2. **Clear a stale lock.** Also remove a leftover: `find "$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +`.',
    '   1. **Clear a stale lock** (below), the leftover included: `find "$dir/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} + 2>/dev/null`',
  ])("is named by a stale-lock step that removes it in %s", (line) => {
    expect(isLeftoverStep(line)).toBe(true);
  });

  it.each([
    "The lock was once named `ship-spec-check.lock`.",
    '2. **Clear a stale lock.** `rm -rf "$(git rev-parse --git-common-dir)/ship-spec-check.lock"`',
    '2. **Clear a stale lock.** `find "$dir/ship-spec-check.lock" -mmin +120`, then remove it',
    '- its folder is older: `find "$dir/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +`',
    'find "$dir/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +',
  ])("is named outside such a step in %s", (line) => {
    expect(isLeftoverStep(line)).toBe(false);
  });

  it("is named only by a stale-lock step that removes its leftover", () => {
    const mentions = leftoverMentions();
    expect(
      mentions.some((mention) =>
        mention.startsWith(".claude/skills/ship-spec/SKILL.md:"),
      ),
      "ship-spec's stale-lock step removes the leftover",
    ).toBe(true);
    expect(
      mentions.filter(
        (mention) => !isLeftoverStep(mention.replace(/^[^:]+:\d+:/, "")),
      ),
    ).toEqual([]);
  });
});
