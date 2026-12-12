// Turns terminal key presses into Doom's key events.
//
// Most terminals report key presses but not releases. So a key counts as
// held for a while after its last press: a moment after the first press
// (firstHold), and a shorter time after each repeat. When no more presses
// come, the key is released. Terminals with the kitty keyboard protocol do
// report releases; see kitty.ts.

import {
  KEY_BACKSPACE,
  KEY_DOWNARROW,
  KEY_ENTER,
  KEY_ESCAPE,
  KEY_F,
  KEY_LEFTARROW,
  KEY_PAUSE,
  KEY_RIGHTARROW,
  KEY_RSHIFT,
  KEY_TAB,
  KEY_UPARROW,
} from "./keys.ts";

/** The parts of a key press this needs (mudui's KeyEvent has them) */
export interface KeyPress {
  key: string;
  ctrl: boolean;
  alt: boolean;
  meta: boolean;
  shift: boolean;
}

const namedKeys: Record<string, number> = {
  ArrowUp: KEY_UPARROW,
  ArrowDown: KEY_DOWNARROW,
  ArrowLeft: KEY_LEFTARROW,
  ArrowRight: KEY_RIGHTARROW,
  Enter: KEY_ENTER,
  Escape: KEY_ESCAPE,
  Tab: KEY_TAB,
  Backspace: KEY_BACKSPACE,
  Delete: KEY_BACKSPACE,
  Pause: KEY_PAUSE,
  " ": " ".charCodeAt(0),
};
for (let i = 1; i <= 12; i++) namedKeys[`F${i}`] = KEY_F[i]!;

/** Keys that move the player, which run when Shift is held (or with "always run") */
const movementKeys = new Set([
  KEY_UPARROW,
  KEY_DOWNARROW,
  KEY_LEFTARROW,
  KEY_RIGHTARROW,
  ..."wasd".split("").map((letter) => letter.charCodeAt(0)),
]);

/**
 * Doom's key code for a key press, or null for keys Doom doesn't use and
 * for Ctrl and Alt combinations (Ctrl+C belongs to the app).
 */
export function doomKey(press: KeyPress): number | null {
  if (press.ctrl || press.alt || press.meta) return null;
  const named = namedKeys[press.key];
  if (named !== undefined) return named;
  // Letters, digits and symbols are their ASCII codes. Doom wants letters
  // in lowercase, for the cheat codes; Shift is held separately.
  if (press.key.length === 1) {
    const code = press.key.toLowerCase().charCodeAt(0);
    if (code >= 32 && code < 127) return code;
  }
  return null;
}

export interface KeyTiming {
  /**
   * How long a key counts as held after its first press, in ms. Longer than
   * the terminal's repeat delay makes holding a key smooth; shorter makes a
   * quick tap move less.
   */
  firstHold: number;
  /** How long after each repeated press, in ms (more than the time between repeats) */
  repeatHold: number;
  /** Work repeatHold out from how fast the terminal repeats keys */
  learnRepeat: boolean;
}

export const defaultKeyTiming: KeyTiming = {
  firstHold: 220,
  repeatHold: 100,
  learnRepeat: true,
};

/** The repeat hold before the terminal's repeat speed is known */
const UNLEARNED_REPEAT_HOLD = 100;

/** The middle value */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** Holds Doom keys down until no more presses come */
export class HeldKeys {
  /** When each held key is released, by Doom key code */
  #releaseAt = new Map<number, number>();
  /** When each held key was last pressed */
  #lastPress = new Map<number, number>();
  /** Recent times between key repeats, in ms */
  #repeatGaps: number[] = [];

  constructor(
    /** Sends a key to Doom: down or up */
    private send: (key: number, down: boolean) => void,
    /** The timing to use, read on every press so it can change while playing */
    private timing: () => KeyTiming = () => defaultKeyTiming,
  ) {}

  /**
   * The repeat hold learned from the terminal: twice the time between its
   * repeats, so one late repeat doesn't release the key. Null until a few
   * repeats were seen.
   */
  get learnedRepeatHold(): number | null {
    if (this.#repeatGaps.length < 3) return null;
    return Math.round(
      Math.min(250, Math.max(40, median(this.#repeatGaps) * 2 + 20)),
    );
  }

  /** The repeat hold in use now */
  get repeatHold(): number {
    const timing = this.timing();
    if (!timing.learnRepeat) return timing.repeatHold;
    return this.learnedRepeatHold ?? UNLEARNED_REPEAT_HOLD;
  }

  /** A press from the terminal. Doom sees a key down, like a real key repeat. */
  press(key: number, now: number) {
    const held = this.#releaseAt.has(key);
    const last = this.#lastPress.get(key);
    // Gaps between repeats are short and even; longer ones are the repeat delay
    if (held && last !== undefined && now - last < 150) {
      this.#repeatGaps.push(now - last);
      if (this.#repeatGaps.length > 15) this.#repeatGaps.shift();
    }
    this.#lastPress.set(key, now);
    this.send(key, true);
    this.#releaseAt.set(
      key,
      now + (held ? this.repeatHold : this.timing().firstHold),
    );
  }

  /** Holds a key until `until`, without a new key down if it is held already */
  hold(key: number, until: number) {
    if (!this.#releaseAt.has(key)) this.send(key, true);
    this.#releaseAt.set(key, Math.max(until, this.#releaseAt.get(key) ?? 0));
  }

  /** When `key` will be released, or undefined when it isn't held */
  releaseTime(key: number): number | undefined {
    return this.#releaseAt.get(key);
  }

  /** Releases the keys whose time is up */
  update(now: number) {
    for (const [key, time] of this.#releaseAt) {
      if (time > now) continue;
      this.#releaseAt.delete(key);
      this.#lastPress.delete(key);
      this.send(key, false);
    }
  }

  releaseAll() {
    for (const key of this.#releaseAt.keys()) this.send(key, false);
    this.#releaseAt.clear();
    this.#lastPress.clear();
  }

  get held(): number[] {
    return [...this.#releaseAt.keys()];
  }
}

/**
 * Handles key presses for Doom when the terminal reports only presses:
 * maps them to Doom keys, holds them, and holds Shift with movement keys to
 * run.
 */
export class DoomKeyboard {
  readonly keys: HeldKeys;

  constructor(
    send: (key: number, down: boolean) => void,
    timing: () => KeyTiming = () => defaultKeyTiming,
  ) {
    this.keys = new HeldKeys(send, timing);
  }

  /** Returns whether Doom used the key */
  press(press: KeyPress, now: number): boolean {
    const key = doomKey(press);
    if (key === null) return false;
    this.keys.press(key, now);
    // Shift runs: hold it as long as the movement key
    if (movementKeys.has(key) && press.shift) {
      this.keys.hold(KEY_RSHIFT, this.keys.releaseTime(key)!);
    }
    return true;
  }

  update(now: number) {
    this.keys.update(now);
  }

  releaseAll() {
    this.keys.releaseAll();
  }
}
