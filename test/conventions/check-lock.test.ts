// The check lock (#1114): the full `pnpm check` of every worktree of a
// `ship-spec` or `ship-issues` run takes one lock, the folder
// `pnpm-check.lock` in the library clone's common git folder, so that two
// full checks never run at once in one clone. Every command of the lock in
// the skills and the docs names that folder there, never one in a
// worktree's own git folder; the lock's old name, `ship-spec-check.lock`,
// is named only by a step that removes its leftover, older than two hours.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { folderFiles, read, root } from "./repository.js";

// The lock, as a command names it: the folder in the common git folder.
const lock = "--git-common-dir)/pnpm-check.lock";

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
function commands(text: string): Line[] {
  let fenced = false;
  return text.split(/\r?\n/).flatMap((line, index) => {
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

// The `.lock` folders a command names (`pnpm-lock.yaml` and
// `shared.lock.json` are files, not folders).
function lockFolders(command: string): string[] {
  return [...command.matchAll(/[\w-]+\.lock(?![\w.])/g)].map(([name]) => name);
}

// Whether a command removes the leftover of the old lock once it is older
// than two hours.
function removesLeftover(command: string): boolean {
  return (
    command.includes(`/${leftover}"`) &&
    command.includes("-mmin +120") &&
    command.includes("rm -rf")
  );
}

// The commands of `text` that name a `.lock` folder other than the lock in
// the common git folder, the removal of the leftover aside.
function strayLockCommands(text: string): Line[] {
  return commands(text).filter(({ text: command }) => {
    if (removesLeftover(command)) return false;
    const folders = lockFolders(command);
    return (
      folders.some((folder) => folder !== "pnpm-check.lock") ||
      command.split("pnpm-check.lock").length - 1 !==
        command.split(lock).length - 1
    );
  });
}

// Whether a line naming the old lock is a step that removes its leftover: a
// list item with a command that removes it.
function isLeftoverStep(line: string): boolean {
  return (
    /^\s*(?:\d+\.|-)\s/.test(line) &&
    commands(line).some(({ text: command }) => removesLeftover(command))
  );
}

// The skill and doc files, by their path from the root.
function lockFiles(): string[] {
  return [".claude/skills", "docs"].flatMap((folder) =>
    folderFiles(join(root, folder))
      .filter((file) => file.endsWith(".md"))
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
  return result.stdout
    .split(/\r?\n/)
    .filter((line) => line !== "" && !line.startsWith(`${self}:`));
}

describe("a command of the check lock", () => {
  it.each([
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock"',
    'lock="$(git rev-parse --path-format=absolute --git-dir)/pnpm-check.lock"',
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/check.lock"',
    'mkdir "$(git rev-parse --git-common-dir)/../pnpm-check.lock"',
    "run `mkdir .git/pnpm-check.lock` first",
    'mkdir "$lock" "$(git rev-parse --path-format=absolute --git-common-dir)/other.lock"',
  ])("is stray in %s", (line) => {
    const text = line.includes("`")
      ? `before\n${line}\nafter`
      : `before\n\`\`\`sh\n${line}\n\`\`\`\nafter`;
    expect(strayLockCommands(text)).not.toEqual([]);
  });

  it.each([
    'lock="$(git rev-parse --path-format=absolute --git-common-dir)/pnpm-check.lock"',
    'timeout 100 sh -c \'until mkdir "$1" 2>/dev/null; do sleep 10; done\' _ "$lock"',
    'echo "ship-spec <repo>#<ticket>" > "$lock/holder"',
    "the lock is the folder `pnpm-check.lock`, and `pnpm-lock.yaml` is a file",
    "`pnpm skills:copy` reads `.claude/shared.lock.json`",
    'remove `find "$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +`',
  ])("is not stray in %s", (line) => {
    const text = line.includes("`")
      ? `before\n${line}\nafter`
      : `before\n\`\`\`sh\n${line}\n\`\`\`\nafter`;
    expect(strayLockCommands(text)).toEqual([]);
  });

  it("names pnpm-check.lock in the common git folder, in every skill and doc", () => {
    const files = lockFiles();
    expect(files).toEqual(
      expect.arrayContaining([
        ".claude/skills/ship-spec/SKILL.md",
        "docs/agents/development-loop.md",
      ]),
    );
    expect(
      commands(read(".claude/skills/ship-spec/SKILL.md")).some(({ text }) =>
        text.includes(lock),
      ),
      "ship-spec's SKILL.md names the lock in a command",
    ).toBe(true);
    expect(
      files.flatMap((file) =>
        strayLockCommands(read(file)).map(
          ({ number, text }) => `${file}:${String(number)}: ${text.trim()}`,
        ),
      ),
    ).toEqual([]);
  });
});

describe("the old lock, ship-spec-check.lock", () => {
  it.each([
    '2. **Clear a stale lock.** Also remove a leftover: `find "$(git rev-parse --path-format=absolute --git-common-dir)/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +`.',
    '   - the leftover, `find "$dir/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +`',
  ])("is named by a step that removes it in %s", (line) => {
    expect(isLeftoverStep(line)).toBe(true);
  });

  it.each([
    "The lock was once named `ship-spec-check.lock`.",
    '2. **Clear a stale lock.** `rm -rf "$(git rev-parse --git-common-dir)/ship-spec-check.lock"`',
    '2. **Clear a stale lock.** `find "$dir/ship-spec-check.lock" -mmin +120`, then remove it',
    'find "$dir/ship-spec-check.lock" -maxdepth 0 -mmin +120 -exec rm -rf {} +',
  ])("is named outside such a step in %s", (line) => {
    expect(isLeftoverStep(line)).toBe(false);
  });

  it("is named only by a step that removes its leftover", () => {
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
