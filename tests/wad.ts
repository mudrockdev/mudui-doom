// Finds a WAD for tests in wad/. No WADs ship with the project, so tests
// that need one are skipped when there is none.

import { readdirSync } from "fs";
import { join } from "path";

const folder = join(import.meta.dir, "../wad");

function findWad(): string | undefined {
  try {
    const name = readdirSync(folder).find((file) =>
      file.toLowerCase().endsWith(".wad"),
    );
    return name ? join(folder, name) : undefined;
  } catch {
    return undefined;
  }
}

/** The path of a WAD in wad/, or undefined when there is none */
export const testWad = findWad();
