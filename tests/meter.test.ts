import { expect, test } from "bun:test";
import { VirtualTerminal } from "mudui";
import { formatRate, OutputMeter } from "../src/doom/meter.svelte.ts";

test("counts the frames and bytes that reach the terminal in the last second", () => {
  const terminal = new VirtualTerminal();
  const meter = new OutputMeter(terminal);
  expect(meter.summary).toBe("0 fps, 0 B/s");

  terminal.write("12345");
  meter.frameWritten(true, 0);
  meter.frameWritten(true, 10); // wrote nothing: not a frame
  terminal.write("é"); // 2 bytes
  meter.frameWritten(true, 20);
  meter.update(500);
  expect(meter.summary).toBe("2 fps, 7 B/s");
  // The terminal still gets everything
  expect(terminal.output).toBe("12345é");

  // A second later, those frames are gone
  meter.frameWritten(true, 1100);
  meter.update(1500);
  expect(meter.summary).toBe("0 fps, 0 B/s");
});

test("the frame that only shows the meter's new numbers isn't counted", () => {
  const terminal = new VirtualTerminal();
  const meter = new OutputMeter(terminal);
  terminal.write("picture");
  meter.frameWritten(true, 0);
  meter.update(100);
  expect(meter.summary).toBe("1 fps, 7 B/s");

  // The status line redraws with the new numbers, with no new picture
  terminal.write("1 fps, 7 B/s");
  meter.frameWritten(false, 200);
  // The first frame is over a second old; the second would still count
  meter.update(1100);
  expect(meter.summary).toBe("0 fps, 0 B/s");
});

test("stop gives the terminal its own write back", () => {
  const terminal = new VirtualTerminal();
  const meter = new OutputMeter(terminal);
  meter.stop();
  terminal.write("after");
  meter.frameWritten(true, 0);
  meter.update(100);
  expect(meter.summary).toBe("0 fps, 0 B/s");
  expect(terminal.output).toBe("after");
});

test("rates read as B/s, KB/s and MB/s", () => {
  expect(formatRate(512)).toBe("512 B/s");
  expect(formatRate(48 * 1024)).toBe("48 KB/s");
  expect(formatRate(3.5 * 1024 * 1024)).toBe("3.5 MB/s");
});
