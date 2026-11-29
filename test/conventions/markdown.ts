// The parts of a Markdown file the conventions tests read: its lines, its
// headings and the lines of a section.

// The lines of a text, without the empty one after its last newline.
export function lines(text: string): string[] {
  const all = text.split(/\r?\n/);
  return all.at(-1) === "" ? all.slice(0, -1) : all;
}

// Each line of a Markdown file, and whether it is prose: outside fenced code
// blocks, where a `#` starts a heading.
function markedLines(text: string): { line: string; prose: boolean }[] {
  let fenced = false;
  return lines(text).map((line) => {
    if (line.startsWith("```")) fenced = !fenced;
    return { line, prose: !fenced };
  });
}

// The lines of a Markdown file outside fenced code blocks, where a `#` starts
// a heading.
export function proseLines(text: string): string[] {
  return markedLines(text)
    .filter(({ prose }) => prose)
    .map(({ line }) => line);
}

// The headings of one level, without their `#`s.
export function headings(text: string, level: "##" | "###"): string[] {
  const prefix = `${level} `;
  return proseLines(text)
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length));
}

// The lines under a heading, up to the next heading of the same or a higher
// level; undefined when the heading is missing. With `code`, the lines of
// its fenced code blocks too.
export function section(
  text: string,
  heading: string,
  { code = false }: { code?: boolean } = {},
): string[] | undefined {
  const all = markedLines(text).filter(({ prose }) => code || prose);
  const start = all.findIndex(({ line, prose }) => prose && line === heading);
  if (start === -1) return undefined;
  const level = heading.indexOf(" ");
  const end = all.findIndex(
    ({ line, prose }, i) =>
      i > start && prose && /^#+ /.test(line) && line.indexOf(" ") <= level,
  );
  return all
    .slice(start + 1, end === -1 ? undefined : end)
    .map(({ line }) => line);
}
