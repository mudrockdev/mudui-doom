// Helps change engine/doom.patch, our changes to the original Doom source.
//
//   bun scripts/engine-source.ts edit   copies the source to .work/patched with
//                                       the patch applied, to edit there
//   bun scripts/engine-source.ts diff   writes the changes in .work/patched
//                                       back to engine/doom.patch
//
// The original source in doom/ is never changed. `diff` needs the `diff`
// program (diffutils), which only developers need.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { applyPatch } from "../src/doom/patch.ts";

const root = join(import.meta.dir, "..");
const sourceFolder = join(root, "doom/linuxdoom-1.10");
const patchFile = join(root, "engine/doom.patch");
const work = join(root, ".work");

/** The original source files, by name */
async function readOriginal(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const name of readdirSync(sourceFolder)) {
    if (!/\.[ch]$/.test(name)) continue;
    files.set(name, await Bun.file(join(sourceFolder, name)).text());
  }
  return files;
}

function writeFolder(folder: string, files: Map<string, string>) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of files) writeFileSync(join(folder, name), text);
}

const command = process.argv[2];
if (command === "edit") {
  const original = await readOriginal();
  writeFolder(join(work, "original"), original);
  writeFolder(
    join(work, "patched"),
    applyPatch(original, await Bun.file(patchFile).text()),
  );
  console.log(
    "Edit the files in .work/patched, then run: bun scripts/engine-source.ts diff",
  );
} else if (command === "diff") {
  writeFolder(join(work, "original"), await readOriginal());
  // Links named a and b, so the paths in the patch start with a/ and b/
  rmSync(join(work, "a"), { force: true });
  rmSync(join(work, "b"), { force: true });
  await Bun.$`ln -s original a && ln -s patched b`.cwd(work).quiet();
  const diff = await Bun.$`diff -ruN a b`.cwd(work).nothrow().quiet();
  rmSync(join(work, "a"), { force: true });
  rmSync(join(work, "b"), { force: true });
  // diff exits with 1 when the folders differ, 2 on trouble
  if (diff.exitCode > 1) {
    console.error(diff.stderr.toString());
    process.exit(1);
  }
  // Timestamps would change the patch on every run; leave them out
  const text = diff.stdout
    .toString()
    .replace(/^((?:---|\+\+\+) [^\t\n]+)\t[^\n]*/gm, "$1");
  writeFileSync(patchFile, text);
  console.log(`Wrote engine/doom.patch (${text.split("\n").length} lines)`);
} else {
  console.error("Usage: bun scripts/engine-source.ts edit|diff");
  process.exit(2);
}
