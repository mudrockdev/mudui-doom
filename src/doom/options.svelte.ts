// The settings the player can change in the options menu (the M key), kept
// in settings.json between runs.

import { defaultKeyTiming } from "./input.ts";
import type { Renderer } from "./picture.ts";

/**
 * How frames are scaled up to the terminal: FSR 3 (where the GPU can run
 * it; FSR 1 elsewhere), FSR 1, bilinear, or not at all (the terminal
 * scales the picture).
 */
export type Upscaler = "fsr3" | "fsr1" | "bilinear" | "none";

/**
 * How many pixels are rendered before upscaling: about Doom's own size
 * (240 rows), half the size shown, or the full size (no upscaling).
 */
export type RenderSize = "doom" | "half" | "full";

/**
 * How the picture reaches the terminal:
 *
 * - `loop`: the renderer (three.js or bitmap) shows every picture Doom
 *   draws, through the terminal's graphics protocol where there is one.
 *   three.js redraws 35 times a second, whether or not anything changed.
 * - `diff`: the picture is painted into the cells with half-block
 *   characters, like the rest of the UI. mudui only redraws when the picture
 *   changes, and only writes the cells that differ from the last frame.
 */
export type FrameMode = "loop" | "diff";

export interface Options {
  frames: FrameMode;
  renderer: Renderer;
  /** Draw on the GPU (through Vulkan), or on the CPU */
  gpu: boolean;
  upscaler: Upscaler;
  renderSize: RenderSize;
  /** FSR's sharpening, in stops: 0 is the sharpest, 2 barely sharpens */
  sharpness: number;
  /** Make every other frame from the motion of the pixels */
  frameGeneration: boolean;
  showStatus: boolean;
  alwaysRun: boolean;
  /** Use real key releases where the terminal reports them (kitty keyboard protocol) */
  keyReleases: boolean;
  /** Key timing for terminals without key releases, in ms */
  firstHold: number;
  repeatHold: number;
  learnRepeat: boolean;
  /** Play the sound effects */
  sound: boolean;
  /** Show Doom's picture in the system tray too */
  tray: boolean;
}

export const defaultOptions: Options = {
  frames: "loop",
  renderer: "three",
  gpu: true,
  upscaler: "fsr1",
  renderSize: "doom",
  sharpness: 0.2,
  frameGeneration: false,
  showStatus: true,
  alwaysRun: false,
  keyReleases: true,
  sound: true,
  tray: false,
  ...defaultKeyTiming,
};

/** Keeps the saved values that are valid, and the defaults for the rest */
export function cleanOptions(saved: unknown): Options {
  const options = { ...defaultOptions };
  if (typeof saved !== "object" || !saved) return options;
  const values = saved as Record<string, unknown>;
  const pick = <K extends keyof Options>(
    key: K,
    valid: (value: unknown) => boolean,
  ) => {
    if (valid(values[key])) options[key] = values[key] as Options[K];
  };
  const oneOf =
    (...choices: unknown[]) =>
    (value: unknown) =>
      choices.includes(value);
  const boolean = (value: unknown) => typeof value === "boolean";
  const between = (low: number, high: number) => (value: unknown) =>
    typeof value === "number" && value >= low && value <= high;

  pick("frames", oneOf("loop", "diff"));
  pick("renderer", oneOf("three", "bitmap"));
  pick("gpu", boolean);
  pick("upscaler", oneOf("fsr3", "fsr1", "bilinear", "none"));
  pick("renderSize", oneOf("doom", "half", "full"));
  pick("sharpness", between(0, 2));
  pick("frameGeneration", boolean);
  pick("showStatus", boolean);
  pick("alwaysRun", boolean);
  pick("keyReleases", boolean);
  pick("firstHold", between(30, 1000));
  pick("repeatHold", between(20, 500));
  pick("learnRepeat", boolean);
  pick("sound", boolean);
  pick("tray", boolean);
  return options;
}

/** Reactive options: the UI updates when they change */
export function createOptions(initial: Options): Options {
  const options = $state({ ...initial });
  return options;
}
