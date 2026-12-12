import { expect, test } from "bun:test";
import {
  DoomKeyboard,
  doomKey,
  HeldKeys,
  type KeyPress,
} from "../src/doom/input.ts";
import {
  KEY_ENTER,
  KEY_ESCAPE,
  KEY_F,
  KEY_RSHIFT,
  KEY_TAB,
  KEY_UPARROW,
} from "../src/doom/keys.ts";

function key(name: string, modifiers: Partial<KeyPress> = {}): KeyPress {
  return {
    key: name,
    ctrl: false,
    alt: false,
    meta: false,
    shift: false,
    ...modifiers,
  };
}

test("maps terminal keys to Doom's keys", () => {
  expect(doomKey(key("ArrowUp"))).toBe(KEY_UPARROW);
  expect(doomKey(key("Enter"))).toBe(KEY_ENTER);
  expect(doomKey(key("Escape"))).toBe(KEY_ESCAPE);
  expect(doomKey(key("Tab"))).toBe(KEY_TAB);
  expect(doomKey(key("F10"))).toBe(KEY_F[10]);
  expect(doomKey(key(" "))).toBe(32);
  expect(doomKey(key("3"))).toBe("3".charCodeAt(0));
  // Letters in lowercase, for the cheat codes
  expect(doomKey(key("I", { shift: true }))).toBe("i".charCodeAt(0));
});

test("leaves Ctrl and Alt combinations, and unknown keys, to the app", () => {
  expect(doomKey(key("c", { ctrl: true }))).toBeNull();
  expect(doomKey(key("x", { alt: true }))).toBeNull();
  expect(doomKey(key("PageUp"))).toBeNull();
});

test("holds a key until presses stop coming, longer after the first press", () => {
  const events: string[] = [];
  const keys = new HeldKeys(
    (code, down) => events.push(`${down ? "down" : "up"} ${code}`),
    () => ({ firstHold: 500, repeatHold: 100, learnRepeat: false }),
  );
  keys.press(65, 0);
  keys.update(400);
  expect(events).toEqual(["down 65"]); // still waiting for the key repeat
  keys.press(65, 450); // the key repeat starts
  keys.update(540);
  expect(keys.held).toEqual([65]);
  keys.update(551);
  expect(events).toEqual(["down 65", "down 65", "up 65"]);
  expect(keys.held).toEqual([]);
});

test("learns how fast the terminal repeats keys, and lets go soon after the repeats stop", () => {
  const events: string[] = [];
  const keys = new HeldKeys(
    (code, down) => events.push(`${down ? "down" : "up"} ${code}`),
    () => ({ firstHold: 200, repeatHold: 300, learnRepeat: true }),
  );
  expect(keys.learnedRepeatHold).toBeNull();
  // A held key: the first repeat after 180 ms, then one every 30 ms
  let time = 0;
  keys.press(65, time);
  for (time = 180; time <= 480; time += 30) keys.press(65, time);
  expect(keys.learnedRepeatHold).toBe(80); // twice 30, and 20 to spare
  // Let go: released 80 ms after the last repeat, not 300
  keys.update(time - 30 + 79);
  expect(keys.held).toEqual([65]);
  keys.update(time - 30 + 80);
  expect(keys.held).toEqual([]);
});

test("Shift with a movement key runs", () => {
  const events: string[] = [];
  const keyboard = new DoomKeyboard((code, down) =>
    events.push(`${down ? "down" : "up"} ${code}`),
  );
  keyboard.press(key("ArrowUp", { shift: true }), 0);
  expect(events).toEqual([`down ${KEY_UPARROW}`, `down ${KEY_RSHIFT}`]);
  keyboard.update(10_000);
  expect(events).toContain(`up ${KEY_RSHIFT}`);

  events.length = 0;
  keyboard.press(key("e"), 20_000); // not a movement key: no running
  expect(events).toEqual(["down 101"]);
  expect(keyboard.press(key("c", { ctrl: true }), 30_001)).toBe(false);
});
