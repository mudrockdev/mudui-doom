// Turns the player's choices (an IWAD, PWADs, a map, a skill) into Doom's
// command line, after checking the files, so problems get clear messages
// before Doom starts.

import { doomConfigFile, saveFolder } from "./paths.ts";
import {
  readIwad,
  readWad,
  resolveWarp,
  WadError,
  type WadInfo,
} from "./wad.ts";

export interface LaunchChoice {
  iwad: string;
  pwads?: string[];
  /** A map to start on, such as "E1M3" or "MAP07" */
  warp?: string;
  /** 1 (I'm too young to die) to 5 (Nightmare!) */
  skill?: number;
  /** More arguments for Doom, passed on unchanged */
  extraArgs?: string[];
}

export interface Launch {
  iwad: WadInfo;
  pwads: WadInfo[];
  /** Doom's command line arguments */
  args: string[];
}

export function prepareLaunch(choice: LaunchChoice): Launch {
  const iwad = readIwad(choice.iwad);
  const pwads = (choice.pwads ?? []).map((path) => {
    const wad = readWad(path);
    if (wad.kind === "IWAD") {
      throw new WadError(
        `${wad.name} is an IWAD, a whole game. Choose it as the game instead of loading it on top.`,
      );
    }
    return wad;
  });
  if (pwads.length > 0 && iwad.game === "Doom (shareware)") {
    throw new WadError(
      "The shareware version of Doom can't load PWADs. Use the full game.",
    );
  }

  const args = [
    "-iwad",
    iwad.path,
    "-config",
    doomConfigFile(),
    "-savedir",
    saveFolder(iwad.path),
  ];
  if (pwads.length > 0) args.push("-file", ...pwads.map((wad) => wad.path));
  if (choice.warp)
    args.push("-warp", ...resolveWarp(choice.warp, [iwad, ...pwads]));
  if (choice.skill !== undefined) {
    if (
      !Number.isInteger(choice.skill) ||
      choice.skill < 1 ||
      choice.skill > 5
    ) {
      throw new WadError("The skill is a number from 1 to 5.");
    }
    args.push("-skill", String(choice.skill));
  }
  args.push(...(choice.extraArgs ?? []));
  return { iwad, pwads, args };
}
