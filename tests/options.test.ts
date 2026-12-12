import { expect, test } from "bun:test";
import { cleanOptions, defaultOptions } from "../src/doom/options.svelte.ts";

test("keeps valid saved options and drops the rest", () => {
  expect(cleanOptions(undefined)).toEqual(defaultOptions);
  const options = cleanOptions({
    frames: "diff",
    renderer: "bitmap",
    upscaler: "fsr9",
    sharpness: 1.5,
    firstHold: -4,
    gpu: "yes",
    sound: false,
    tray: "please",
  });
  expect(options.frames).toBe("diff");
  expect(cleanOptions({ frames: "sometimes" }).frames).toBe("loop");
  expect(options.renderer).toBe("bitmap");
  expect(options.upscaler).toBe(defaultOptions.upscaler);
  expect(options.sharpness).toBe(1.5);
  expect(options.firstHold).toBe(defaultOptions.firstHold);
  expect(options.gpu).toBe(true);
  expect(options.sound).toBe(false);
  expect(options.tray).toBe(false);
  expect(cleanOptions({ tray: true }).tray).toBe(true);
});
