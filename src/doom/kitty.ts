// The kitty keyboard protocol, which reports key releases as well as
// presses: https://sw.kovidgoyal.net/kitty/keyboard-protocol/
//
// kitty, Ghostty, WezTerm, foot and some others support it. While the game
// is shown, the app asks the terminal to report every key this way, and
// reads the raw input itself. mudui ignores these sequences.

import {
  KEY_BACKSPACE,
  KEY_DOWNARROW,
  KEY_ENTER,
  KEY_ESCAPE,
  KEY_F,
  KEY_LEFTARROW,
  KEY_PAUSE,
  KEY_RALT,
  KEY_RCTRL,
  KEY_RIGHTARROW,
  KEY_RSHIFT,
  KEY_TAB,
  KEY_UPARROW,
} from "./keys.ts";

/** Asks the terminal which kitty keyboard flags are on. Terminals with the protocol reply. */
export const QUERY_KITTY_KEYBOARD = "\x1b[?u";
/**
 * Turns the protocol on (pushing the flags on the terminal's stack):
 * 1 disambiguates keys, 2 reports repeats and releases, 8 reports every
 * key as an escape code (otherwise letters would have no releases).
 */
export const ENABLE_KITTY_KEYBOARD = "\x1b[>11u";
/** Turns it off again (pops the flags) */
export const DISABLE_KITTY_KEYBOARD = "\x1b[<u";

/** Whether input holds the terminal's reply to QUERY_KITTY_KEYBOARD */
export function hasKittyReply(data: string): boolean {
  return /\x1b\[\?\d+u/.test(data);
}

export interface KittyKey {
  /** The Unicode code point of the key, or the number of a functional key */
  code: number;
  /** The final character of the sequence: "u", "~", or a letter for arrows and F1 to F4 */
  final: string;
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
  action: "press" | "repeat" | "release";
}

// CSI code[:alternates] ; modifiers[:event] [; text] final
const sequence =
  /\x1b\[(\d*)(?::[\d:]*)?(?:;(\d*)(?::(\d))?)?(?:;[\d:]*)?([u~ABCDEFHPQRS])/g;

/** The key events in a piece of raw input */
export function parseKittyKeys(data: string): KittyKey[] {
  const keys: KittyKey[] = [];
  for (const match of data.matchAll(sequence)) {
    const modifiers = Math.max(0, Number(match[2] || 1) - 1);
    const event = Number(match[3] || 1);
    keys.push({
      code: Number(match[1] || 1),
      final: match[4]!,
      shift: (modifiers & 1) !== 0,
      alt: (modifiers & 2) !== 0,
      ctrl: (modifiers & 4) !== 0,
      action: event === 3 ? "release" : event === 2 ? "repeat" : "press",
    });
  }
  return keys;
}

const letterKeys: Record<string, number> = {
  A: KEY_UPARROW,
  B: KEY_DOWNARROW,
  C: KEY_RIGHTARROW,
  D: KEY_LEFTARROW,
  P: KEY_F[1],
  Q: KEY_F[2],
  R: KEY_F[3],
  S: KEY_F[4],
};

const tildeKeys: Record<number, number> = {
  3: KEY_BACKSPACE, // Delete
  11: KEY_F[1],
  12: KEY_F[2],
  13: KEY_F[3],
  14: KEY_F[4],
  15: KEY_F[5],
  17: KEY_F[6],
  18: KEY_F[7],
  19: KEY_F[8],
  20: KEY_F[9],
  21: KEY_F[10],
  23: KEY_F[11],
  24: KEY_F[12],
};

/** Code points the protocol uses for keys without text */
const codeKeys: Record<number, number> = {
  9: KEY_TAB,
  13: KEY_ENTER,
  27: KEY_ESCAPE,
  127: KEY_BACKSPACE,
  57362: KEY_PAUSE,
  57414: KEY_ENTER, // the keypad's Enter
  // Shift, Ctrl and Alt on their own, left and right: Doom's run, fire and strafe
  57441: KEY_RSHIFT,
  57447: KEY_RSHIFT,
  57442: KEY_RCTRL,
  57448: KEY_RCTRL,
  57443: KEY_RALT,
  57449: KEY_RALT,
};

/** Doom's key code for a key, or null for keys Doom doesn't use */
export function kittyDoomKey(key: KittyKey): number | null {
  if (key.final === "~") return tildeKeys[key.code] ?? null;
  if (key.final !== "u") return letterKeys[key.final] ?? null;
  const special = codeKeys[key.code];
  if (special !== undefined) return special;
  // Letters, digits and symbols are their ASCII codes, letters in lowercase
  if (key.code >= 32 && key.code < 127)
    return String.fromCharCode(key.code).toLowerCase().charCodeAt(0);
  return null;
}
