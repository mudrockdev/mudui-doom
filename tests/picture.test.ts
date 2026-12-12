import { expect, test } from "bun:test";
import { squarePixels } from "../src/doom/picture.ts";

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
