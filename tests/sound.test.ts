import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { DoomGame } from "../src/doom/game.svelte.ts";
import {
  installedSoundPlayers,
  LEAD_MS,
  NO_PLAYER_MESSAGE,
  SoundOutput,
  type AudioPipe,
  type SoundPlayer,
} from "../src/doom/sound.ts";
import { testWad } from "./wad.ts";

const RATE = 1000; // one frame per ms keeps the numbers simple

/** An audio player that keeps what it was given, and can be made to stop */
class FakePlayer implements AudioPipe {
  written: Int16Array[] = [];
  closed = false;
  exited: Promise<{ code: number; output: string }>;
  stopWith!: (code: number, output: string) => void;

  constructor(readonly command: string[]) {
    this.exited = new Promise((resolve) => {
      this.stopWith = (code, output) => resolve({ code, output });
    });
  }

  write(samples: Int16Array) {
    this.written.push(samples);
  }

  close() {
    this.closed = true;
  }

  /** Frames written so far */
  get frames() {
    return this.written.reduce((sum, samples) => sum + samples.length / 2, 0);
  }
}

const players: SoundPlayer[] = [
  { name: "first", command: ["first"] },
  { name: "second", command: ["second"] },
];

/** A sound output whose mix is a steady tone, with fake players */
function makeOutput(list = players) {
  const started: FakePlayer[] = [];
  const output = new SoundOutput({
    rate: RATE,
    mix: (frames) => new Int16Array(frames * 2).fill(100),
    players: list,
    spawn: (command) => {
      const player = new FakePlayer(command);
      started.push(player);
      return player;
    },
  });
  return { output, started };
}

test("finds the audio players that are installed, best first", () => {
  const installed = installedSoundPlayers(44100, (name) =>
    name === "aplay" || name === "pacat" ? `/usr/bin/${name}` : null,
  );
  expect(installed.map((player) => player.name)).toEqual(["pacat", "aplay"]);
  expect(installed[0]!.command).toContain("--rate=44100");
});

test("says what to install when there is no audio player", () => {
  const { output, started } = makeOutput([]);
  expect(output.playing).toBe(false);
  expect(output.status).toBe(NO_PLAYER_MESSAGE);
  output.feed(0);
  expect(started).toEqual([]);
});

test("writes the sound a little ahead, as time passes", () => {
  const { output, started } = makeOutput();
  expect(output.status).toBe("Playing through first.");
  const player = started[0]!;

  output.feed(1000);
  expect(player.frames).toBe(LEAD_MS);
  // Nothing more is due at the same time
  output.feed(1000);
  expect(player.frames).toBe(LEAD_MS);
  output.feed(1020);
  expect(player.frames).toBe(LEAD_MS + 20);
});

test("after a pause, starts again from now instead of catching up", () => {
  const { output, started } = makeOutput();
  const player = started[0]!;
  output.feed(1000);
  output.feed(6000);
  // Not five seconds of sound at once
  expect(player.frames).toBe(LEAD_MS * 2);
});

test("when a player stops, tries the next one and says so", async () => {
  const { output, started } = makeOutput();
  started[0]!.stopWith(1, "warning\nno sound server here");
  await Bun.sleep(0);
  expect(started.length).toBe(2);
  expect(output.status).toBe("Playing through second.");

  started[1]!.stopWith(1, "");
  await Bun.sleep(0);
  expect(output.playing).toBe(false);
  expect(output.status).toBe("No sound: second stopped (exit code 1).");
});

test("stopping closes the player", () => {
  const { output, started } = makeOutput();
  output.stop();
  expect(started[0]!.closed).toBe(true);
  expect(output.playing).toBe(false);
});

let game: DoomGame | undefined;
afterEach(() => {
  game?.stop();
  game = undefined;
});

test.skipIf(!testWad)(
  "the game sends its sound to the player, and stops it when sound is turned off",
  () => {
    const folder = mkdtempSync(join(tmpdir(), "mudui-doom-sound-"));
    const started: FakePlayer[] = [];
    game = new DoomGame({
      args: [
        "-iwad",
        testWad!,
        "-config",
        join(folder, "default.cfg"),
        "-savedir",
        folder,
      ],
      manualClock: true,
      sound: true,
      soundOutput: {
        players: [{ name: "fake", command: ["fake"] }],
        spawn: (command) => {
          const player = new FakePlayer(command);
          started.push(player);
          return player;
        },
      },
    });
    expect(game.start()).toBe("running");
    expect(game.soundStatus).toBe("Playing through fake.");
    game.advance(1, 1000);
    expect(started[0]!.frames).toBe((44100 * LEAD_MS) / 1000);

    game.sound = false;
    expect(started[0]!.closed).toBe(true);
    expect(game.soundStatus).toBe("");
    game.sound = true;
    expect(started.length).toBe(2);
  },
);
