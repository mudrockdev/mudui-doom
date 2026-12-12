import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  DoomEngine,
  EventType,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
} from "../src/doom/engine.ts";
import { KEY_ESCAPE, KEY_F } from "../src/doom/keys.ts";
import { testWad } from "./wad.ts";

const folder = mkdtempSync(join(tmpdir(), "mudui-doom-test-"));
const config = join(folder, "default.cfg");
let engine: DoomEngine | undefined;

afterEach(() => {
  engine?.close();
  engine = undefined;
});

/** Starts Doom with the test WAD and time that only moves with runTics */
function startDoom(...args: string[]): DoomEngine {
  engine = new DoomEngine({
    args: ["-iwad", testWad!, "-config", config, "-savedir", folder, ...args],
    manualClock: true,
  });
  expect(engine.start()).toBe("running");
  return engine;
}

function runTics(engine: DoomEngine, tics: number) {
  for (let i = 0; i < tics; i++) {
    engine.advanceClock(1);
    engine.frame();
  }
}

/** How many different colors the picture has */
function countColors(pixels: Uint8Array): number {
  const colors = new Set<number>();
  for (let i = 0; i < pixels.length; i += 4) {
    colors.add((pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!);
  }
  return colors.size;
}

test("compiles, and stops with a message instead of closing the app when there is no WAD", () => {
  engine = new DoomEngine({ args: ["-config", config], manualClock: true });
  expect(engine.compileTime).toBeGreaterThan(0);
  expect(engine.start()).toBe("error");
  expect(engine.message).toContain("no files found");
  expect(engine.frame()).toBe(-1);
});

test("stops with a message for a file that isn't a WAD", () => {
  const notWad = join(folder, "notes.wad");
  writeFileSync(notWad, "these are not the lumps you are looking for");
  engine = new DoomEngine({
    args: ["-iwad", notWad, "-config", config],
    manualClock: true,
  });
  expect(engine.start()).toBe("error");
  expect(engine.message).toContain("doesn't have IWAD or PWAD id");
});

test.skipIf(!testWad)("draws the title screen", () => {
  const engine = startDoom();
  expect(engine.gameMode).not.toBe("unknown");
  expect(engine.pixels.length).toBe(SCREEN_WIDTH * SCREEN_HEIGHT * 4);

  // No time has passed: nothing to run yet
  expect(engine.frame()).toBe(0);
  runTics(engine, 5);
  expect(engine.frameCount).toBeGreaterThan(0);
  // A picture, not a blank screen
  expect(countColors(engine.pixels)).toBeGreaterThan(50);
  expect(engine.takeLog()).toContain("R_Init: Init DOOM refresh daemon");
});

test.skipIf(!testWad)(
  "runs one tic for each tic of time, and none when no time passed",
  () => {
    const engine = startDoom();
    engine.advanceClock(3);
    expect(engine.frame()).toBe(3);
    expect(engine.frame()).toBe(0);
  },
);

test.skipIf(!testWad)("plays the demos, and starts a level with -warp", () => {
  const demo = startDoom();
  // The title screen, then the first demo (version 1.9) plays
  runTics(demo, 400);
  expect(demo.status).toBe("running");
  expect(demo.takeLog()).not.toContain("different game version");
  demo.close();

  const game = startDoom("-warp", "1", "1", "-skill", "3");
  runTics(game, 10);
  expect(game.status).toBe("running");
  expect(countColors(game.pixels)).toBeGreaterThan(50);
});

test.skipIf(!testWad)(
  "quitting from the menu stops the engine without closing the app",
  () => {
    const engine = startDoom();
    runTics(engine, 2);
    const press = (key: number) => {
      engine.postEvent(EventType.keyDown, key);
      runTics(engine, 2);
      engine.postEvent(EventType.keyUp, key);
      runTics(engine, 2);
    };
    press(KEY_F[10]); // quit, which asks first
    press("y".charCodeAt(0));
    expect(engine.status).toBe("quit");
    expect(engine.frame()).toBe(-1);
  },
);

test.skipIf(!testWad)(
  "saves a game into the save folder and loads it again",
  () => {
    // startDoom gives Doom the test's folder for saves
    const game = startDoom("-warp", "1", "1");
    runTics(game, 10);
    const press = (key: number) => {
      game.postEvent(EventType.keyDown, key);
      runTics(game, 2);
      game.postEvent(EventType.keyUp, key);
      runTics(game, 2);
    };
    press(KEY_F[2]); // the save menu
    press(13); // the first slot: type a name
    for (const letter of "test") press(letter.charCodeAt(0));
    press(13);
    runTics(game, 5);
    expect(game.status).toBe("running");
    expect(existsSync(join(folder, "doomsav0.dsg"))).toBe(true);
    game.close();

    const loaded = startDoom("-loadgame", "0");
    runTics(loaded, 10);
    expect(loaded.status).toBe("running");
    expect(loaded.takeLog()).not.toContain("Error");
  },
);

/** The loudest sample in a mix */
function loudest(samples: Int16Array): number {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}

test.skipIf(!testWad)(
  "mixes the sound effects: silence, then the menu's sound, then silence when it ends",
  () => {
    const engine = startDoom();
    runTics(engine, 2);
    const tenth = engine.soundRate / 10;
    expect(engine.soundRate).toBe(44100);
    expect(loudest(engine.mixSound(tenth))).toBe(0);

    // Opening Doom's menu plays a sound, in the middle: as loud on both sides
    engine.postEvent(EventType.keyDown, KEY_ESCAPE);
    runTics(engine, 1);
    const mix = engine.mixSound(tenth);
    expect(mix.length).toBe(tenth * 2);
    expect(loudest(mix)).toBeGreaterThan(1000);
    expect(mix[200]).toBe(mix[201]!);

    // A second is longer than the sound
    for (let i = 0; i < 10; i++) engine.mixSound(tenth);
    expect(loudest(engine.mixSound(tenth))).toBe(0);
  },
);

test.skipIf(!testWad)("mixes at most half a second at a time", () => {
  const engine = startDoom();
  expect(engine.mixSound(engine.soundRate * 2).length).toBe(engine.soundRate);
  expect(engine.mixSound(0).length).toBe(0);
  engine.close();
  expect(engine.mixSound(100).length).toBe(0);
});
