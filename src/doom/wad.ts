// Reads WAD files: whether a file is an IWAD (a whole game) or a PWAD (maps
// and mods to load on top), which game it is, and where WADs are on this
// computer. Only the header and the list of lumps are read.

import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  statSync,
} from "fs";
import { homedir } from "os";
import { basename, delimiter, join, resolve } from "path";

export interface WadInfo {
  /** The full path of the file */
  path: string;
  /** The file name, such as "DOOM2.WAD" */
  name: string;
  /** IWAD: a whole game. PWAD: maps and mods for a game. */
  kind: "IWAD" | "PWAD";
  /** The game, such as "Doom II", or null for a PWAD */
  game: string | null;
  /** The maps in the file, such as ["E1M1", "E1M2"] or ["MAP01"] */
  maps: string[];
  /** The names of all lumps */
  lumps: string[];
}

/** A problem with a WAD file, with a message for the player */
export class WadError extends Error {}

const HEADER_SIZE = 12;
const DIRECTORY_ENTRY_SIZE = 16;

/** Reads a WAD's header and lump names. Throws a WadError for files that aren't WADs. */
export function readWad(path: string): WadInfo {
  const fullPath = resolve(path);
  if (!existsSync(fullPath))
    throw new WadError(`There is no file at ${fullPath}.`);
  if (statSync(fullPath).isDirectory()) {
    throw new WadError(
      `${fullPath} is a folder. Give the path of a .wad file.`,
    );
  }

  const file = openSync(fullPath, "r");
  try {
    const size = statSync(fullPath).size;
    const header = Buffer.alloc(HEADER_SIZE);
    const notWad = `${fullPath} isn't a WAD file: WADs start with "IWAD" or "PWAD".`;
    if (readSync(file, header, 0, HEADER_SIZE, 0) < HEADER_SIZE)
      throw new WadError(notWad);
    const kind = header.toString("latin1", 0, 4);
    if (kind !== "IWAD" && kind !== "PWAD") throw new WadError(notWad);

    const lumpCount = header.readInt32LE(4);
    const directoryStart = header.readInt32LE(8);
    const directorySize = lumpCount * DIRECTORY_ENTRY_SIZE;
    if (
      lumpCount < 0 ||
      directoryStart < 0 ||
      directoryStart + directorySize > size
    ) {
      throw new WadError(
        `${fullPath} is damaged: its list of lumps is past the end of the file.`,
      );
    }

    const directory = Buffer.alloc(directorySize);
    readSync(file, directory, 0, directorySize, directoryStart);
    const lumps: string[] = [];
    for (let i = 0; i < lumpCount; i++) {
      const name = directory.toString("latin1", i * 16 + 8, i * 16 + 16);
      lumps.push(name.replace(/\0.*$/, "").toUpperCase());
    }
    const maps = lumps.filter((lump) => /^(E\dM\d|MAP\d\d)$/.test(lump));
    return {
      path: fullPath,
      name: basename(fullPath),
      kind,
      game:
        kind === "IWAD"
          ? identifyGame(basename(fullPath), new Set(lumps))
          : null,
      maps,
      lumps,
    };
  } finally {
    closeSync(file);
  }
}

/** Which game an IWAD is, from its lumps (and its name, for Final Doom) */
function identifyGame(name: string, lumps: Set<string>): string {
  const file = name.toLowerCase();
  if (lumps.has("FREEDOOM"))
    return lumps.has("MAP01") ? "Freedoom: Phase 2" : "Freedoom: Phase 1";
  if (lumps.has("MAP01")) {
    if (file.startsWith("tnt")) return "Final Doom: TNT: Evilution";
    if (file.startsWith("plutonia"))
      return "Final Doom: The Plutonia Experiment";
    return "Doom II";
  }
  if (lumps.has("E4M1")) return "The Ultimate Doom";
  if (lumps.has("E2M1")) return "Doom (registered)";
  if (lumps.has("E1M1")) return "Doom (shareware)";
  return "Unknown game";
}

/** Checks a file given as the IWAD, with a clear message when it can't be one */
export function readIwad(path: string): WadInfo {
  const wad = readWad(path);
  if (wad.kind === "PWAD") {
    throw new WadError(
      `${wad.name} is a PWAD (maps or a mod), not a whole game. ` +
        `Choose an IWAD such as doom.wad or doom2.wad, and load ${wad.name} on top of it with --file.`,
    );
  }
  if (wad.maps.length === 0)
    throw new WadError(`${wad.name} is an IWAD without any maps.`);
  return wad;
}

/** The folders searched for WADs, in order */
export function wadFolders(): string[] {
  const home = homedir();
  const folders = [process.cwd(), join(process.cwd(), "wad")];
  if (process.env.DOOMWADDIR) folders.push(process.env.DOOMWADDIR);
  if (process.env.DOOMWADPATH)
    folders.push(...process.env.DOOMWADPATH.split(delimiter).filter(Boolean));
  const dataHome = process.env.XDG_DATA_HOME || join(home, ".local/share");
  folders.push(
    join(dataHome, "doom"),
    "/usr/share/games/doom",
    "/usr/share/doom",
  );
  return folders;
}

/** Every readable WAD in the folders, IWADs first, each file once */
export function findWads(folders = wadFolders()): WadInfo[] {
  const seen = new Set<string>();
  const wads: WadInfo[] = [];
  for (const folder of folders) {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch {
      continue; // a folder that doesn't exist
    }
    for (const name of names.sort()) {
      if (!name.toLowerCase().endsWith(".wad")) continue;
      try {
        const path = realpathSync(join(folder, name));
        if (seen.has(path)) continue;
        seen.add(path);
        wads.push(readWad(path));
      } catch {
        // not a WAD after all, or not readable: leave it out
      }
    }
  }
  return wads.sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === "IWAD" ? -1 : 1,
  );
}

/**
 * Turns a map name into Doom's -warp arguments: "E1M3" → ["1", "3"],
 * "MAP07" or "7" → ["7"]. Throws for anything else.
 */
export function warpArguments(map: string): string[] {
  const episode = /^e(\d)m(\d)$/i.exec(map.trim());
  if (episode) return [episode[1]!, episode[2]!];
  const level = /^(?:map)?(\d{1,2})$/i.exec(map.trim());
  if (level && Number(level[1]) >= 1) return [String(Number(level[1]))];
  throw new WadError(
    `"${map}" isn't a map name. Use one like E1M3 (Doom) or MAP07 (Doom II).`,
  );
}

/**
 * Checks a map for --warp against the maps in the WADs, and returns Doom's
 * -warp arguments. Doom reads them without checks, so a map that isn't
 * there would stop it.
 */
export function resolveWarp(map: string, wads: WadInfo[]): string[] {
  const args = warpArguments(map);
  const maps = new Set(wads.flatMap((wad) => wad.maps));
  const name =
    args.length === 2
      ? `E${args[0]}M${args[1]}`
      : `MAP${args[0]!.padStart(2, "0")}`;
  if (!maps.has(name)) {
    const examples = [...maps].slice(0, 3).join(", ");
    throw new WadError(
      `There is no map ${name} in ${wads.map((wad) => wad.name).join(" or ")}.` +
        (examples ? ` Its maps are named like ${examples}.` : ""),
    );
  }
  return args;
}
