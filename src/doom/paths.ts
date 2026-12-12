// Where the app keeps saves and settings: $XDG_DATA_HOME/mudui-doom, or
// ~/.local/share/mudui-doom.

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { basename, join } from "path";

export function dataFolder(): string {
  const base = process.env.XDG_DATA_HOME || join(homedir(), ".local/share");
  return join(base, "mudui-doom");
}

/** Doom's own settings file (keys, volume, screen size and so on) */
export function doomConfigFile(): string {
  mkdirSync(dataFolder(), { recursive: true });
  return join(dataFolder(), "default.cfg");
}

/**
 * The folder for an IWAD's saves, so Doom's saves and Doom II's don't
 * overwrite each other. Named after the IWAD's file name: saves/doom2.
 */
export function saveFolder(iwadPath: string): string {
  const name = basename(iwadPath)
    .replace(/\.wad$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_");
  const folder = join(dataFolder(), "saves", name || "game");
  mkdirSync(folder, { recursive: true });
  return folder;
}

/** What the app remembers between runs */
export interface Settings {
  /** The IWAD chosen last */
  iwad?: string;
  /** The PWADs loaded on top last time */
  pwads?: string[];
  /** The options menu's settings (checked with cleanOptions when loaded) */
  options?: unknown;
}

function settingsFile(): string {
  return join(dataFolder(), "settings.json");
}

export function loadSettings(): Settings {
  try {
    const settings = JSON.parse(readFileSync(settingsFile(), "utf8"));
    return typeof settings === "object" && settings ? settings : {};
  } catch {
    return {}; // none yet, or unreadable: start over
  }
}

export function saveSettings(settings: Settings) {
  try {
    mkdirSync(dataFolder(), { recursive: true });
    writeFileSync(settingsFile(), `${JSON.stringify(settings, null, 2)}\n`);
  } catch {
    // Not being able to remember the choice shouldn't stop the game
  }
}
