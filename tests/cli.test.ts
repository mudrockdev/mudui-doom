import { expect, test } from "bun:test";
import { CommandExit } from "mudui/cli";
import { cli, parseCommandLine, splitDoomArgs } from "../src/cli.ts";

// throw instead of exiting, and keep the output
const output: string[] = [];
cli.exitOverride().configureOutput({
  writeOut: (text) => output.push(text),
  writeErr: (text) => output.push(text),
});

test("without arguments, there is no IWAD and the picker is shown", () => {
  const options = parseCommandLine([]);
  expect(options.iwad).toBeUndefined();
  expect(options.pwads).toEqual([]);
  // Not given: the saved options are used
  expect(options.frames).toBeUndefined();
  expect(options.renderer).toBeUndefined();
  expect(options.showStatus).toBeUndefined();
  expect(options.alwaysRun).toBeUndefined();
  expect(options.sound).toBeUndefined();
  expect(options.tray).toBeUndefined();
});

test("the IWAD as an argument or with --iwad", () => {
  expect(parseCommandLine(["doom2.wad"]).iwad).toBe("doom2.wad");
  expect(parseCommandLine(["--iwad", "doom.wad"]).iwad).toBe("doom.wad");
  expect(() => parseCommandLine(["doom.wad", "--iwad", "doom2.wad"])).toThrow(
    CommandExit,
  );
  expect(output.join("")).toContain("give the IWAD once");
});

test("PWADs, map, skill and the other options", () => {
  const options = parseCommandLine([
    "doom2.wad",
    "--file",
    "a.wad",
    "b.wad",
    "--warp",
    "MAP07",
    "--skill",
    "4",
    "--frames",
    "diff",
    "--renderer",
    "bitmap",
    "--no-status",
    "--always-run",
    "--no-sound",
    "--tray",
  ]);
  expect(options.pwads).toEqual(["a.wad", "b.wad"]);
  expect(options.warp).toBe("MAP07");
  expect(options.skill).toBe(4);
  expect(options.frames).toBe("diff");
  expect(options.renderer).toBe("bitmap");
  expect(options.showStatus).toBe(false);
  expect(options.alwaysRun).toBe(true);
  expect(options.sound).toBe(false);
  expect(options.tray).toBe(true);
});

test("anything after -- goes to Doom unchanged", () => {
  expect(splitDoomArgs(["doom.wad", "--", "-fast", "--weird"])).toEqual({
    appArgs: ["doom.wad"],
    doomArgs: ["-fast", "--weird"],
  });
  expect(parseCommandLine(["doom.wad", "--", "-nomonsters"]).doomArgs).toEqual([
    "-nomonsters",
  ]);
});

test("bad arguments exit with a message", () => {
  output.length = 0;
  expect(() => parseCommandLine(["--skill", "9"])).toThrow(CommandExit);
  expect(output.join("")).toContain("expected a skill from 1");
  expect(() => parseCommandLine(["--renderer", "ascii"])).toThrow(CommandExit);
  expect(() => parseCommandLine(["--frames", "sometimes"])).toThrow(
    CommandExit,
  );
  expect(() => parseCommandLine(["--nope"])).toThrow("unknown option '--nope'");
});

test("--help lists the options and keys", () => {
  output.length = 0;
  expect(() => parseCommandLine(["--help"])).toThrow(CommandExit);
  const help = output.join("");
  expect(help).toContain("--warp <map>");
  expect(help).toContain("Anything after -- goes to Doom unchanged");
});
