// Doom's engine, compiled from C when it starts, with Bun's built-in TinyCC
// (cc() from bun:ffi). No compiler needs to be installed, only the system's
// C headers.
//
// The sources are written to a cache folder named after their hash, since
// TinyCC reads them from files. Each engine is compiled fresh: Doom keeps
// its state in global variables, so a new copy is the only clean way to
// start again after it stops.

import { cc, CString, toArrayBuffer, type Pointer } from "bun:ffi";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { engineSources } from "./sources.ts" with { type: "macro" };

/** Doom's picture size, in pixels */
export const SCREEN_WIDTH = 320;
export const SCREEN_HEIGHT = 200;

/** What the engine is doing */
export type EngineStatus = "not started" | "running" | "quit" | "error";
const statuses: EngineStatus[] = ["not started", "running", "quit", "error"];

/** Doom's event types (evtype_t in d_event.h) */
export const EventType = { keyDown: 0, keyUp: 1, mouse: 2 } as const;

/** The game an IWAD is, as Doom tells them apart */
export type GameMode =
  "shareware" | "registered" | "commercial" | "retail" | "unknown";
const gameModes: GameMode[] = [
  "shareware",
  "registered",
  "commercial",
  "retail",
  "unknown",
];

const symbols = {
  doom_add_argument: { args: ["cstring"], returns: "void" },
  doom_start: { args: [], returns: "int" },
  doom_frame: { args: [], returns: "int" },
  doom_post_event: { args: ["int", "int", "int", "int"], returns: "void" },
  doom_status: { args: [], returns: "int" },
  doom_message: { args: [], returns: "ptr" },
  doom_pixels: { args: [], returns: "ptr" },
  doom_frame_count: { args: [], returns: "int" },
  doom_take_log: { args: [], returns: "ptr" },
  doom_use_manual_clock: { args: [], returns: "void" },
  doom_advance_clock: { args: ["int"], returns: "void" },
  doom_game_mode: { args: [], returns: "int" },
  doom_shutdown: { args: [], returns: "void" },
  doom_set_always_run: { args: ["int"], returns: "void" },
  doom_mix_sound: { args: ["int"], returns: "ptr" },
  doom_sound_rate: { args: [], returns: "int" },
} as const;

type Library = ReturnType<typeof cc<typeof symbols>>;

/** The project folder, when the app runs from its source code */
const projectFolder = join(import.meta.dir, "../..");

/**
 * Where the engine's sources are written for compiling: cache/ in the
 * project when the app runs from its source code, and otherwise (a single
 * executable or the npm package) $XDG_CACHE_HOME/mudui-doom or
 * ~/.cache/mudui-doom.
 */
export function cacheFolder(): string {
  if (existsSync(join(projectFolder, "engine/doom.patch")))
    return join(projectFolder, "cache");
  const base = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
  return join(base, "mudui-doom");
}

/**
 * Writes the engine's sources to a folder in the cache (once per version of
 * the sources) and returns the path of the file to compile.
 */
export function writeSources(cache = cacheFolder()): string {
  const files = engineSources();
  const hash = Bun.hash(JSON.stringify(files)).toString(16);
  const folder = join(cache, `engine-${hash}`);
  const main = join(folder, "doom.c");
  if (existsSync(main)) return main;

  // Write to a temporary folder and rename it, so a half-written folder
  // (from a crash, or two copies of the app starting at once) is never used
  const temporary = `${folder}.${process.pid}.tmp`;
  rmSync(temporary, { recursive: true, force: true });
  mkdirSync(temporary, { recursive: true });
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(temporary, name), text);
  try {
    renameSync(temporary, folder);
  } catch {
    // Another copy of the app got there first
    rmSync(temporary, { recursive: true, force: true });
  }
  return main;
}

export interface EngineOptions {
  /** Doom's command line arguments, such as ["-iwad", "doom.wad", "-warp", "1", "1"] */
  args?: string[];
  /** For tests: time only moves with advanceClock() */
  manualClock?: boolean;
  /** Where to keep the compiled sources (default: cacheFolder()) */
  cache?: string;
}

/** Turns TinyCC's error into a message that says what to do */
function compileError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /include file '(stdio|stdlib|string|unistd)\.h' not found/.test(message)
  ) {
    return new Error(
      "Doom couldn't be compiled because the system's C headers are missing.\n" +
        "Install them: glibc-devel (Fedora), libc6-dev (Debian, Ubuntu), " +
        "musl-dev (Alpine), or Xcode's command line tools (macOS: xcode-select --install).\n\n" +
        message,
    );
  }
  return new Error(`Doom couldn't be compiled:\n${message}`);
}

/** A running copy of Doom */
export class DoomEngine {
  #library: Library;
  #closed = false;
  #pixels: Uint8Array;
  /** How long compiling took, in milliseconds */
  readonly compileTime: number;

  constructor(options: EngineOptions = {}) {
    const source = writeSources(options.cache);
    const started = performance.now();
    try {
      this.#library = cc({
        source,
        symbols,
        // Not LINUX, which would include values.h: it needs float.h, which
        // Bun's TinyCC lacks
        define: { NORMALUNIX: "1" },
        // The 1997 code has hundreds of warnings, which would hide the errors
        flags: ["-w"],
      });
    } catch (error) {
      throw compileError(error);
    }
    this.compileTime = performance.now() - started;

    const engine = this.#library.symbols;
    for (const argument of options.args ?? []) {
      engine.doom_add_argument(Buffer.from(`${argument}\0`));
    }
    if (options.manualClock) engine.doom_use_manual_clock();

    const pixels = engine.doom_pixels();
    if (!pixels) throw new Error("The engine has no picture");
    this.#pixels = new Uint8Array(
      toArrayBuffer(pixels as Pointer, 0, SCREEN_WIDTH * SCREEN_HEIGHT * 4),
    );
  }

  get #engine() {
    if (this.#closed)
      throw new Error(
        "This engine was closed. Make a new DoomEngine to play again.",
      );
    return this.#library.symbols;
  }

  /** Starts Doom: loads the WADs and shows the title screen, or the game */
  start(): EngineStatus {
    return statuses[this.#engine.doom_start()] ?? "error";
  }

  /**
   * Runs the tics that are due (Doom runs 35 a second) and draws a picture
   * when any ran. Returns how many ran, or -1 when Doom has stopped.
   */
  frame(): number {
    if (this.#closed) return -1;
    return this.#engine.doom_frame();
  }

  /** Sends Doom a key or mouse event */
  postEvent(type: number, data1: number, data2 = 0, data3 = 0) {
    if (this.#closed) return;
    this.#engine.doom_post_event(type, data1, data2, data3);
  }

  get status(): EngineStatus {
    if (this.#closed) return "quit";
    return statuses[this.#engine.doom_status()] ?? "error";
  }

  /** Why Doom stopped, when status is "error" */
  get message(): string {
    if (this.#closed) return "";
    return readString(this.#engine.doom_message());
  }

  /**
   * The current picture: 320×200 RGBA pixels. It is a view into the engine's
   * memory, so it changes as Doom draws; copy it to keep it.
   */
  get pixels(): Uint8Array {
    return this.#pixels;
  }

  /** Counts the pictures drawn, to tell when there is a new one */
  get frameCount(): number {
    if (this.#closed) return 0;
    return this.#engine.doom_frame_count();
  }

  /** The game Doom is running */
  get gameMode(): GameMode {
    if (this.#closed) return "unknown";
    return gameModes[this.#engine.doom_game_mode()] ?? "unknown";
  }

  /** The text Doom printed since the last call */
  takeLog(): string {
    if (this.#closed) return "";
    return readString(this.#engine.doom_take_log());
  }

  /** Run without holding Shift (Shift then walks) */
  setAlwaysRun(on: boolean) {
    if (!this.#closed) this.#engine.doom_set_always_run(on ? 1 : 0);
  }

  /** Sound frames (left and right) a second, from mixSound() */
  get soundRate(): number {
    if (this.#closed) return 0;
    return this.#engine.doom_sound_rate();
  }

  /**
   * Mixes the next `frames` frames of the sound effects, at most half a
   * second: 16-bit stereo samples, left then right, at soundRate. A copy,
   * so it stays the same when Doom mixes again. Empty when Doom has stopped.
   */
  mixSound(frames: number): Int16Array {
    if (this.#closed) return new Int16Array(0);
    frames = Math.min(Math.floor(frames), Math.floor(this.soundRate / 2));
    if (frames <= 0) return new Int16Array(0);
    const samples = this.#engine.doom_mix_sound(frames);
    if (!samples) return new Int16Array(0);
    return new Int16Array(
      toArrayBuffer(samples as Pointer, 0, frames * 4).slice(0),
    );
  }

  /** With manualClock: moves time on by this many tics */
  advanceClock(tics: number) {
    this.#engine.doom_advance_clock(tics);
  }

  /** Gives back the engine's memory and files. It can't be used afterwards. */
  close() {
    if (this.#closed) return;
    // A copy, so the last picture stays when the engine's memory is gone
    this.#pixels = this.#pixels.slice();
    this.#library.symbols.doom_shutdown();
    this.#library.close();
    this.#closed = true;
  }
}

function readString(pointer: Pointer | bigint | null): string {
  return pointer ? new CString(pointer as Pointer).toString() : "";
}
