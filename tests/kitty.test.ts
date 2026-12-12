import { expect, test } from "bun:test";
import {
  hasKittyReply,
  kittyDoomKey,
  parseKittyKeys,
} from "../src/doom/kitty.ts";
import { KEY_F, KEY_RCTRL, KEY_RSHIFT, KEY_UPARROW } from "../src/doom/keys.ts";

test("reads presses, repeats and releases", () => {
  // w pressed, repeated, released; the up arrow released; Ctrl+C
  const keys = parseKittyKeys(
    "\x1b[119u\x1b[119;1:2u\x1b[119;1:3u\x1b[1;1:3A\x1b[99;5u",
  );
  expect(
    keys.map((key) => [key.code, key.final, key.action, key.ctrl]),
  ).toEqual([
    [119, "u", "press", false],
    [119, "u", "repeat", false],
    [119, "u", "release", false],
    [1, "A", "release", false],
    [99, "u", "press", true],
  ]);
});

test("turns them into Doom's keys, Shift and Ctrl included", () => {
  const doomKeyOf = (data: string) => kittyDoomKey(parseKittyKeys(data)[0]!);
  expect(doomKeyOf("\x1b[119u")).toBe("w".charCodeAt(0));
  expect(doomKeyOf("\x1b[1;1:3A")).toBe(KEY_UPARROW);
  expect(doomKeyOf("\x1b[21~")).toBe(KEY_F[10]);
  expect(doomKeyOf("\x1b[57441u")).toBe(KEY_RSHIFT);
  expect(doomKeyOf("\x1b[57442;5u")).toBe(KEY_RCTRL);
  expect(doomKeyOf("\x1b[57376u")).toBeNull(); // F13: not a Doom key
});

test("recognizes the terminal's answer to the question about the protocol", () => {
  expect(hasKittyReply("\x1b[?0u")).toBe(true);
  expect(hasKittyReply("\x1b[A")).toBe(false);
});
