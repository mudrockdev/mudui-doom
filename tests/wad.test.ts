import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { prepareLaunch } from "../src/doom/launch.ts";
import {
  findWads,
  readIwad,
  readWad,
  resolveWarp,
  warpArguments,
  type WadInfo,
} from "../src/doom/wad.ts";
import { testWad } from "./wad.ts";

const folder = mkdtempSync(join(tmpdir(), "mudui-doom-wads-"));
process.env.XDG_DATA_HOME = join(folder, "data");

/** Writes a WAD with these (empty) lumps */
function makeWad(name: string, kind: "IWAD" | "PWAD", lumps: string[]): string {
  const header = Buffer.alloc(12);
  header.write(kind, 0, "latin1");
  header.writeInt32LE(lumps.length, 4);
  header.writeInt32LE(12, 8);
  const directory = Buffer.alloc(lumps.length * 16);
  lumps.forEach((lump, i) => directory.write(lump, i * 16 + 8, "latin1"));
  const path = join(folder, name);
  writeFileSync(path, Buffer.concat([header, directory]));
  return path;
}

const doom2 = makeWad("doom2.wad", "IWAD", [
  "PLAYPAL",
  "MAP01",
  "THINGS",
  "MAP02",
]);
const ultimate = makeWad("doomu.wad", "IWAD", ["E1M1", "E2M1", "E4M1"]);
const maps = makeWad("maps.wad", "PWAD", ["MAP01", "THINGS"]);
writeFileSync(join(folder, "notes.wad"), "not a wad at all");

test("reads the kind, the game and the maps", () => {
  expect(readWad(doom2)).toMatchObject({
    name: "doom2.wad",
    kind: "IWAD",
    game: "Doom II",
    maps: ["MAP01", "MAP02"],
  });
  expect(readWad(ultimate).game).toBe("The Ultimate Doom");
  expect(readWad(maps)).toMatchObject({
    kind: "PWAD",
    game: null,
    maps: ["MAP01"],
  });
});

test("clear messages for a missing file, a file that isn't a WAD, and a PWAD as the IWAD", () => {
  expect(() => readWad(join(folder, "nope.wad"))).toThrow(
    "There is no file at",
  );
  expect(() => readWad(join(folder, "notes.wad"))).toThrow("isn't a WAD file");
  expect(() => readIwad(maps)).toThrow(
    "maps.wad is a PWAD (maps or a mod), not a whole game",
  );
});

test("finds the WADs in a folder, IWADs first, and skips files that aren't WADs", () => {
  const names = findWads([folder, folder]).map((wad: WadInfo) => wad.name);
  expect(names).toEqual(["doom2.wad", "doomu.wad", "maps.wad"]);
});

test("map names for --warp", () => {
  expect(warpArguments("E1M3")).toEqual(["1", "3"]);
  expect(warpArguments("map07")).toEqual(["7"]);
  expect(warpArguments("12")).toEqual(["12"]);
  expect(() => warpArguments("hangar")).toThrow("isn't a map name");
  expect(resolveWarp("MAP02", [readWad(doom2)])).toEqual(["2"]);
  expect(() => resolveWarp("E1M1", [readWad(doom2)])).toThrow(
    "There is no map E1M1 in doom2.wad",
  );
});

test("builds Doom's command line from the choices", () => {
  const launch = prepareLaunch({
    iwad: doom2,
    pwads: [maps],
    warp: "MAP01",
    skill: 4,
    extraArgs: ["-fast"],
  });
  expect(launch.args.slice(0, 2)).toEqual(["-iwad", doom2]);
  expect(launch.args).toContain("-config");
  expect(launch.args.join(" ")).toContain(
    `-file ${maps} -warp 1 -skill 4 -fast`,
  );
  expect(launch.args[launch.args.indexOf("-savedir") + 1]).toEndWith(
    "saves/doom2",
  );
  expect(() => prepareLaunch({ iwad: doom2, pwads: [ultimate] })).toThrow(
    "doomu.wad is an IWAD",
  );
});

test.skipIf(!testWad)("reads the test WAD", () => {
  const wad = readIwad(testWad!);
  expect(wad.kind).toBe("IWAD");
  expect(wad.maps.length).toBeGreaterThan(0);
});
