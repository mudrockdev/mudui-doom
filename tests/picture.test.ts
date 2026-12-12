import { expect, test } from "bun:test";
import { squarePixels, trayPicture } from "../src/doom/picture.ts";

test("stretches 320×200 to 320×240 by repeating every fifth row", () => {
  const pixels = new Uint8Array(320 * 200 * 4);
  for (let y = 0; y < 200; y++) pixels.fill(y, y * 320 * 4, (y + 1) * 320 * 4);
  const square = squarePixels({ width: 320, height: 200, pixels });
  expect(square.width).toBe(320);
  expect(square.height).toBe(240);
  const rowValue = (y: number) => square.pixels[y * 320 * 4]!;
  expect([0, 1, 2, 3, 4, 5, 6].map(rowValue)).toEqual([0, 0, 1, 2, 3, 4, 5]);
  expect(rowValue(239)).toBe(199);
});

test("the tray icon is Doom's picture in a square, with bars above and below", () => {
  // Left half red, right half blue
  const pixels = new Uint8Array(320 * 200 * 4);
  for (let i = 0; i < 320 * 200; i++) {
    const left = i % 320 < 160;
    pixels.set(left ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
  }
  const icon = trayPicture({ width: 320, height: 200, pixels }, 64);
  expect(icon.width).toBe(64);
  expect(icon.height).toBe(64);
  const pixel = (x: number, y: number) =>
    Array.from(icon.pixels.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));
  // The picture is 64×48 from row 8 to 55; the bars are see-through
  expect(pixel(0, 7)[3]).toBe(0);
  expect(pixel(0, 8)).toEqual([255, 0, 0, 255]);
  expect(pixel(63, 55)).toEqual([0, 0, 255, 255]);
  expect(pixel(63, 56)[3]).toBe(0);
});

test("each tray icon pixel is the average of the Doom pixels it covers", () => {
  // Black and white columns, one pixel each, average to grey
  const pixels = new Uint8Array(320 * 200 * 4);
  for (let i = 0; i < 320 * 200; i++) {
    const value = i % 2 === 0 ? 0 : 250;
    pixels.set([value, value, value, 255], i * 4);
  }
  // 4 columns to each icon pixel at 80 pixels wide
  const icon = trayPicture({ width: 320, height: 200, pixels }, 80);
  const top = (80 - 60) / 2;
  expect(
    Array.from(icon.pixels.subarray(top * 80 * 4, top * 80 * 4 + 4)),
  ).toEqual([125, 125, 125, 255]);
});

test("a tray icon bigger than Doom's picture repeats its pixels", () => {
  const pixels = new Uint8Array(320 * 200 * 4).fill(200);
  const icon = trayPicture({ width: 320, height: 200, pixels }, 400);
  // 400×300 from 320×200: every icon pixel covers at least one Doom pixel
  const picture = icon.pixels.subarray(50 * 400 * 4, 350 * 400 * 4);
  // Red, green and blue as in Doom's picture; alpha is always 255 (opaque)
  expect(picture.every((value, i) => value === (i % 4 === 3 ? 255 : 200))).toBe(
    true,
  );
});
