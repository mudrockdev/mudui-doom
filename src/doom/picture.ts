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

/** The tray icon's width and height in pixels. The panel scales it down further. */
export const TRAY_ICON_SIZE = 64;

/**
 * Shrinks Doom's picture to a square tray icon. The picture keeps its 4:3
 * shape (64×48 in a 64×64 icon), with see-through bars above and below.
 * Each icon pixel is the average of the Doom pixels it covers, which keeps
 * more of the picture than picking one pixel would.
 */
export function trayPicture(
  picture: RgbaImage,
  size = TRAY_ICON_SIZE,
): RgbaImage {
  const pictureHeight = Math.round(size / DOOM_ASPECT);
  const top = Math.floor((size - pictureHeight) / 2);
  const pixels = new Uint8Array(size * size * 4);
  const source = picture.pixels;
  for (let y = 0; y < pictureHeight; y++) {
    const firstRow = Math.floor((y * picture.height) / pictureHeight);
    // At least one row and column each, for icons bigger than Doom's picture
    const endRow = Math.max(
      firstRow + 1,
      Math.floor(((y + 1) * picture.height) / pictureHeight),
    );
    for (let x = 0; x < size; x++) {
      const firstColumn = Math.floor((x * picture.width) / size);
      const endColumn = Math.max(
        firstColumn + 1,
        Math.floor(((x + 1) * picture.width) / size),
      );
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let row = firstRow; row < endRow; row++) {
        for (let column = firstColumn; column < endColumn; column++) {
          const at = (row * picture.width + column) * 4;
          red += source[at]!;
          green += source[at + 1]!;
          blue += source[at + 2]!;
        }
      }
      const count = (endRow - firstRow) * (endColumn - firstColumn);
      const at = ((top + y) * size + x) * 4;
      pixels[at] = Math.round(red / count);
      pixels[at + 1] = Math.round(green / count);
      pixels[at + 2] = Math.round(blue / count);
      pixels[at + 3] = 255;
    }
  }
  return { width: size, height: size, pixels };
}
