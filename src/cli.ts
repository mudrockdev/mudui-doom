import { command } from "mudui/cli";
import pkg from "../package.json" with { type: "json" };

function skillLevel(value: string): number {
  const skill = Number(value);
  if (!Number.isInteger(skill) || skill < 1 || skill > 5) {
    throw new Error(
      "expected a skill from 1 (I'm too young to die) to 5 (Nightmare!)",
    );
  }
  return skill;
}

export const cli = command(pkg.name)
  .description("Play Doom in the terminal")
  .version(pkg.version)
  .usage("[options] [iwad] [-- doom arguments...]")
  .argument(
    "[iwad]",
    "the game's IWAD, such as doom2.wad (without one, a picker is shown)",
  )
  .option("--iwad <file>", "the game's IWAD, like the argument")
  .option("--file <pwads...>", "PWADs (maps and mods) to load on top")
  .option(
    "--warp <map>",
    "start on a map, such as E1M3 (Doom) or MAP07 (Doom II)",
  )
  .option(
    "--skill <1-5>",
    "the skill level, from 1 (easiest) to 5 (Nightmare!)",
    { parse: skillLevel },
  )
  .option(
    "--frames <mode>",
    "loop (the renderer shows every picture) or diff (the picture is drawn in text cells, and only the cells that change are redrawn). Also in the options menu (M).",
    { choices: ["loop", "diff"] },
  )
  .option(
    "--renderer <name>",
    "three (three.js, on the GPU, scaled with FSR) or bitmap (plain pixels). Also in the options menu (M).",
    { choices: ["three", "bitmap"] },
  )
  .option("--no-status", "hide the status line under the picture")
  .option("--always-run", "run without holding Shift")
  .option("--no-sound", "turn the sound effects off")
  .option(
    "--tray",
    "show the game in the system tray icon too (keys still go to the terminal)",
  )
  .addHelpText(
    "after",
    [
      "Keys:",
      "  arrows, W A S D  move and turn (with Shift to run)",
      "  F, left click    fire",
      "  space, right click  use (open doors, press switches)",
      "  1-7              choose a weapon",
      "  Tab              map",
      "  Escape           Doom's menu",
      "  M                options: graphics, upscaling, keys, sound",
      "  Ctrl+C           quit at once",
      "",
      "Anything after -- goes to Doom unchanged, such as: -- -fast -nomonsters",
    ].join("\n"),
  );

/** Splits off the arguments after "--", which go to Doom unchanged */
export function splitDoomArgs(argv: readonly string[]): {
  appArgs: string[];
  doomArgs: string[];
} {
  const separator = argv.indexOf("--");
  if (separator < 0) return { appArgs: [...argv], doomArgs: [] };
  return {
    appArgs: argv.slice(0, separator),
    doomArgs: argv.slice(separator + 1),
  };
}

/** Parses the command line (default: the process's arguments) */
export function parseCommandLine(
  argv: readonly string[] = process.argv.slice(2),
) {
  const { appArgs, doomArgs } = splitDoomArgs(argv);
  const { args, options } = cli.parse(appArgs);
  const [iwadArgument] = args;
  if (iwadArgument && options.iwad)
    cli.error("give the IWAD once: as an argument or with --iwad, not both");
  return {
    iwad: iwadArgument ?? options.iwad,
    pwads: options.file ?? [],
    warp: options.warp,
    skill: options.skill,
    // These replace the saved options only when given
    frames: options.frames as "loop" | "diff" | undefined,
    renderer: options.renderer as "three" | "bitmap" | undefined,
    showStatus: options.status === false ? false : undefined,
    alwaysRun: options.alwaysRun ? true : undefined,
    sound: options.sound === false ? false : undefined,
    tray: options.tray ? true : undefined,
    doomArgs,
  };
}
