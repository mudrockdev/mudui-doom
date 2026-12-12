// Runs a DoomEngine in the app: calls it often enough to keep up with
// Doom's 35 tics a second, passes keys and mouse buttons to it, and keeps
// its picture, status and log in reactive state for the UI.

import type { RgbaImage } from "mudui";
import {
  DoomEngine,
  EventType,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  type EngineStatus,
} from "./engine.ts";
import {
  DoomKeyboard,
  defaultKeyTiming,
  doomKey,
  type KeyPress,
  type KeyTiming,
} from "./input.ts";
import { kittyDoomKey, type KittyKey } from "./kitty.ts";
import { SoundOutput, type SoundOutputOptions } from "./sound.ts";

export type GameStatus = "starting" | EngineStatus;

export interface GameOptions {
  /** Doom's command line arguments */
  args: string[];
  /** Run without holding Shift */
  alwaysRun?: boolean;
  /** For tests: time only moves with advance(), and there is no timer */
  manualClock?: boolean;
  /** The key timing for terminals without key releases, read on every press */
  keyTiming?: () => KeyTiming;
  /** Play the sound effects through an audio player on the system */
  sound?: boolean;
  /** For tests: how the sound is played (see SoundOutput) */
  soundOutput?: Pick<SoundOutputOptions, "players" | "spawn">;
}

/** How often the engine is called, in ms: twice per tic, so no tic waits long */
const STEP_INTERVAL = 1000 / 70;
/** How many lines of Doom's output to keep */
const LOG_LINES = 300;

/** Doom's mouse buttons, as bits of an ev_mouse event (mousebfire is button 0) */
const MOUSE_FIRE = 1;

export class DoomGame {
  status = $state<GameStatus>("starting");
  /** Why Doom stopped, when status is "error" */
  message = $state("");
  /** The last picture, 320×200. A new object for each new picture. */
  picture = $state.raw<RgbaImage | null>(null);
  /** Doom's output, newest last */
  log = $state.raw<string[]>([]);
  /** Pictures Doom drew in the last second, changed or not */
  fps = $state(0);
  /** While paused (for the options menu), time stands still for Doom */
  paused = $state(false);
  /** Which audio player plays the sound, or why none does. Empty with sound off. */
  soundStatus = $state("");
  /**
   * Skip a picture that is the same as the last one, so nothing redraws
   * while nothing moves (such as on the title screen)
   */
  onlyChanges = false;

  #engine: DoomEngine | null = null;
  #timer: ReturnType<typeof setInterval> | null = null;
  #keyboard: DoomKeyboard;
  #options: GameOptions;
  #mouseButtons = 0;
  #frameTimes: number[] = [];
  #partialLine = "";
  #alwaysRun: boolean;
  #soundOn: boolean;
  #sound: SoundOutput | null = null;
  /** Keys held down through the kitty keyboard protocol */
  #kittyHeld = new Set<number>();
  /** The last letters typed, with when, to tell cheat codes apart */
  #typed: { letter: string; time: number }[] = [];

  constructor(options: GameOptions) {
    this.#options = options;
    this.#keyboard = new DoomKeyboard(
      (key, down) =>
        this.#engine?.postEvent(
          down ? EventType.keyDown : EventType.keyUp,
          key,
        ),
      options.keyTiming ?? (() => defaultKeyTiming),
    );
    this.#alwaysRun = options.alwaysRun ?? false;
    this.#soundOn = options.sound ?? false;
  }

  /** Compiles and starts Doom. Problems end up in status and message. */
  start(): GameStatus {
    try {
      this.#engine = new DoomEngine({
        args: this.#options.args,
        manualClock: this.#options.manualClock,
      });
      this.#engine.setAlwaysRun(this.#alwaysRun);
      this.status = this.#engine.start();
      this.message = this.#engine.message;
    } catch (error) {
      this.status = "error";
      this.message = error instanceof Error ? error.message : String(error);
    }
    this.#readLog();
    if (this.status !== "running") {
      this.#finish();
      return this.status;
    }
    this.#showPicture();
    if (this.#soundOn) this.#startSound();
    if (!this.#options.manualClock)
      this.#timer = setInterval(() => this.step(), STEP_INTERVAL);
    return this.status;
  }

  /** Runs the tics that are due, and shows the new picture */
  step(now = performance.now()) {
    const engine = this.#engine;
    if (!engine || this.status !== "running" || this.paused) return;
    this.#keyboard.update(now);
    const tics = engine.frame();
    this.#readLog();
    if (tics < 0) {
      this.status = engine.status;
      this.message = engine.message;
      this.#finish();
      return;
    }
    if (tics > 0) {
      this.#showPicture();
      this.#countFrame(now);
    }
    this.#sound?.feed(now);
  }

  /** With manualClock: moves time on by `tics` and runs them, one at a time */
  advance(tics: number, now = performance.now()) {
    for (let i = 0; i < tics; i++) {
      this.#engine?.advanceClock(1);
      this.step(now);
    }
  }

  /** A key press from a terminal without key releases. Returns whether Doom used it. */
  key(press: KeyPress, now = performance.now()): boolean {
    if (this.status !== "running") return false;
    const used = this.#keyboard.press(press, now);
    if (used) this.#remember(doomKey(press)!, now);
    return used;
  }

  /** A key press, repeat or release from the kitty keyboard protocol */
  kittyKey(key: KittyKey, now = performance.now()) {
    const engine = this.#engine;
    const code = kittyDoomKey(key);
    if (!engine || this.status !== "running" || code === null) return;
    if (key.action === "release") {
      if (!this.#kittyHeld.delete(code)) return;
      engine.postEvent(EventType.keyUp, code);
      return;
    }
    // Repeats are key downs too, like on a real keyboard, so menus scroll
    this.#kittyHeld.add(code);
    engine.postEvent(EventType.keyDown, code);
    if (key.action === "press") this.#remember(code, now);
  }

  /** Lets go of every key, such as when the options menu opens */
  releaseKeys() {
    this.#keyboard.releaseAll();
    for (const code of this.#kittyHeld)
      this.#engine?.postEvent(EventType.keyUp, code);
    this.#kittyHeld.clear();
  }

  /**
   * The letters typed in the last few seconds, newest last. Cheat codes such
   * as "idmus" have letters the app uses too.
   */
  recentLetters(now = performance.now()): string {
    return this.#typed
      .filter((entry) => entry.time > now - 3000)
      .map((entry) => entry.letter)
      .join("");
  }

  #remember(code: number, now: number) {
    if (code < 97 || code > 122) return; // only letters
    this.#typed.push({ letter: String.fromCharCode(code), time: now });
    if (this.#typed.length > 8) this.#typed.shift();
  }

  /** A mouse button: left fires, right uses */
  mouseButton(button: "left" | "right" | "middle" | "none", down: boolean) {
    const engine = this.#engine;
    if (!engine || this.status !== "running") return;
    if (button === "left") {
      this.#mouseButtons = down
        ? this.#mouseButtons | MOUSE_FIRE
        : this.#mouseButtons & ~MOUSE_FIRE;
      engine.postEvent(EventType.mouse, this.#mouseButtons, 0, 0);
    } else if (button === "right") {
      // Doom has no mouse button for "use", so it is the use key
      engine.postEvent(
        down ? EventType.keyDown : EventType.keyUp,
        " ".charCodeAt(0),
      );
    }
  }

  get alwaysRun() {
    return this.#alwaysRun;
  }

  set alwaysRun(on: boolean) {
    this.#alwaysRun = on;
    this.#engine?.setAlwaysRun(on);
  }

  /** Whether the sound effects play */
  get sound() {
    return this.#soundOn;
  }

  set sound(on: boolean) {
    if (on === this.#soundOn) return;
    this.#soundOn = on;
    if (on && this.status === "running") this.#startSound();
    if (!on) this.#stopSound();
  }

  #startSound() {
    const engine = this.#engine;
    if (!engine || this.#sound) return;
    this.#sound = new SoundOutput({
      rate: engine.soundRate,
      mix: (frames) => engine.mixSound(frames),
      ...this.#options.soundOutput,
      onstatus: (status) => (this.soundStatus = status),
    });
  }

  #stopSound() {
    this.#sound?.stop();
    this.#sound = null;
    this.soundStatus = "";
  }

  /** The repeat hold learned from the terminal's key repeat, or null until it is known */
  get learnedRepeatHold(): number | null {
    return this.#keyboard.keys.learnedRepeatHold;
  }

  get gameMode() {
    return this.#engine?.gameMode ?? "unknown";
  }

  /** Stops the game and gives back the engine's memory */
  stop() {
    if (this.status === "running" || this.status === "starting")
      this.status = "quit";
    this.#finish();
  }

  #finish() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    this.releaseKeys();
    this.#stopSound();
    if (this.#engine) {
      this.#readLog();
      this.#engine.close();
      this.#engine = null;
    }
    if (this.#partialLine) {
      this.log = [...this.log, this.#partialLine].slice(-LOG_LINES);
      this.#partialLine = "";
    }
  }

  /** Shows Doom's current picture, unless it is skipped as unchanged */
  #showPicture() {
    if (!this.#engine) return;
    if (this.onlyChanges && this.#samePicture(this.#engine.pixels)) return;
    this.picture = {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      pixels: this.#engine.pixels.slice(),
    };
  }

  #samePicture(pixels: Uint8Array): boolean {
    const shown = this.picture?.pixels;
    if (!shown) return false;
    const view = (bytes: Uint8Array) =>
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return view(shown).equals(view(pixels));
  }

  #countFrame(now: number) {
    this.#frameTimes.push(now);
    while (this.#frameTimes.length && this.#frameTimes[0]! <= now - 1000)
      this.#frameTimes.shift();
    this.fps = this.#frameTimes.length;
  }

  #readLog() {
    const text = this.#engine?.takeLog();
    if (!text) return;
    const lines = (this.#partialLine + text).split("\n");
    // The last piece has no line break yet
    this.#partialLine = lines.pop() ?? "";
    if (lines.length === 0) return;
    this.log = [...this.log, ...lines].slice(-LOG_LINES);
  }
}
