// Applies a unified diff (the output of `diff -ruN` or `git diff`) to files
// in memory. The engine's changes to the Doom source are one such diff,
// engine/doom.patch, and players don't have a `patch` program on every system.

/** One change to one file */
export interface FilePatch {
  /** The file's path inside the source folder, such as "d_main.c" */
  path: string;
  hunks: Hunk[];
}

interface Hunk {
  /** The line the hunk starts at in the original file, counting from 1 */
  oldStart: number;
  /** Lines as they are in the diff: " context", "-removed" or "+added" */
  lines: string[];
}

/** Reads a unified diff into the changes it makes to each file */
export function parsePatch(text: string): FilePatch[] {
  const files: FilePatch[] = [];
  const lines = text.split("\n");
  let file: FilePatch | null = null;
  let hunk: Hunk | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith("+++ ")) {
      file = { path: diffPath(line.slice(4)), hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (line.startsWith("--- ") || line.startsWith("diff ")) {
      hunk = null;
      continue;
    }
    const header = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(line);
    if (header) {
      if (!file)
        throw new Error(
          `The patch has a change before any file name, at line ${i + 1}`,
        );
      hunk = { oldStart: Number(header[1]), lines: [] };
      file.hunks.push(hunk);
      continue;
    }
    if (!hunk) continue;
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    if (line === "" && i === lines.length - 1) continue;
    const kind = line[0] ?? " ";
    if (kind !== " " && kind !== "-" && kind !== "+") {
      hunk = null;
      continue;
    }
    hunk.lines.push(line === "" ? " " : line);
  }
  return files;
}

/** "b/d_main.c\t2026-12-12 ..." → "d_main.c" */
function diffPath(name: string): string {
  const path = name.split("\t")[0]!.trim();
  return path.replace(/^[ab]\//, "");
}

/**
 * Applies one file's changes to its text. Throws when a change doesn't fit,
 * which means the patch was made for a different version of the file.
 */
export function applyFilePatch(original: string, patch: FilePatch): string {
  const lines = original.split("\n");
  const result: string[] = [];
  /** The next line of `lines` not yet copied to `result` */
  let position = 0;

  for (const hunk of patch.hunks) {
    const before = hunk.lines
      .filter((line) => line[0] !== "+")
      .map((line) => line.slice(1));
    const after = hunk.lines
      .filter((line) => line[0] !== "-")
      .map((line) => line.slice(1));
    const start = findLines(lines, before, hunk.oldStart - 1, position);
    if (start < 0) {
      throw new Error(
        `The patch for ${patch.path} doesn't fit the file near line ${hunk.oldStart}. ` +
          `Is the doom/ submodule at the right version? Try "git submodule update".`,
      );
    }
    result.push(...lines.slice(position, start), ...after);
    position = start + before.length;
  }
  result.push(...lines.slice(position));
  return result.join("\n");
}

/** Where `wanted` appears in `lines`, looking near `guess` first, or -1 */
function findLines(
  lines: string[],
  wanted: string[],
  guess: number,
  from: number,
): number {
  const matches = (start: number) =>
    start >= from &&
    start + wanted.length <= lines.length &&
    wanted.every((line, i) => lines[start + i] === line);
  for (let offset = 0; offset < lines.length; offset++) {
    if (matches(guess + offset)) return guess + offset;
    if (offset > 0 && matches(guess - offset)) return guess - offset;
  }
  return -1;
}

/** Applies a whole patch to a set of files, given and returned by path */
export function applyPatch(
  files: Map<string, string>,
  patchText: string,
): Map<string, string> {
  const result = new Map(files);
  for (const patch of parsePatch(patchText)) {
    // diff -N writes new files as patches against an empty file
    const original = result.get(patch.path) ?? "";
    result.set(patch.path, applyFilePatch(original, patch));
  }
  return result;
}
