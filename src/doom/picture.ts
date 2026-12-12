import type { RgbaImage } from "mudui";

/**
 * Doom's pixels aren't square: its 320×200 picture was shown at the shape
 * of a 4:3 screen, so each pixel is 1.2 times as tall as it is wide. This
 * makes a 320×240 copy, repeating every fifth row, which has square pixels
 * and can be shown as it is.
 */
export function squarePixels(picture: RgbaImage): RgbaImage {
  const width = picture.width;
  const height = Math.round((picture.height * 6) / 5);
  const rowBytes = width * 4;
  const pixels = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const sourceRow = Math.floor((y * picture.height) / height);
    pixels.set(
      picture.pixels.subarray(sourceRow * rowBytes, (sourceRow + 1) * rowBytes),
      y * rowBytes,
    );
  }
  return { width, height, pixels };
}

/** The 4:3 shape Doom was made for */
export const DOOM_ASPECT = 4 / 3;

/** How the picture is drawn: with three.js (and FSR), or with mudui's plain <bitmap> */
export type Renderer = "three" | "bitmap";
