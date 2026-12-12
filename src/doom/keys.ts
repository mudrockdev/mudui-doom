// Doom's key codes (doomdef.h). Letters, digits and most symbols are their
// lowercase ASCII codes.

export const KEY_RIGHTARROW = 0xae;
export const KEY_LEFTARROW = 0xac;
export const KEY_UPARROW = 0xad;
export const KEY_DOWNARROW = 0xaf;
export const KEY_ESCAPE = 27;
export const KEY_ENTER = 13;
export const KEY_TAB = 9;
export const KEY_BACKSPACE = 127;
export const KEY_PAUSE = 0xff;
export const KEY_EQUALS = 0x3d;
export const KEY_MINUS = 0x2d;
export const KEY_RSHIFT = 0x80 + 0x36;
export const KEY_RCTRL = 0x80 + 0x1d;
export const KEY_RALT = 0x80 + 0x38;

/** F1 to F12, by number */
export const KEY_F = [
  0,
  0x80 + 0x3b,
  0x80 + 0x3c,
  0x80 + 0x3d,
  0x80 + 0x3e,
  0x80 + 0x3f,
  0x80 + 0x40,
  0x80 + 0x41,
  0x80 + 0x42,
  0x80 + 0x43,
  0x80 + 0x44,
  0x80 + 0x57,
  0x80 + 0x58,
] as const;
