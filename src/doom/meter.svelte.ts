// Measures what really reaches the terminal: how many frames a second
// write anything, and how many bytes they write. Doom draws 35 pictures a
// second, but the terminal can get far less: while diff patching, pictures
// that repeat aren't drawn, and only the cells that changed are written.

import type { Terminal } from "mudui";

/** Bytes a second, in B/s, KB/s or MB/s */
export function formatRate(bytesPerSecond: number): string {
  if (bytesPerSecond < 1024) return `${bytesPerSecond} B/s`;
  if (bytesPerSecond < 1024 * 1024)
    return `${Math.round(bytesPerSecond / 1024)} KB/s`;
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

export class OutputMeter {
  /** The last second's numbers, such as "12 fps, 48 KB/s" */
  summary = $state(OutputMeter.#describe(0, 0));

  #terminal: Terminal;
  #write: Terminal["write"];
  /** The frames of about the last second that wrote something */
  #frames: { time: number; bytes: number }[] = [];
  /** Bytes written since the last frame ended */
  #bytes = 0;
  /** Whether the summary changed since the last frame */
  #summaryChanged = false;

  constructor(terminal: Terminal) {
    // mudui doesn't count what it writes, so count it on the way out
    this.#terminal = terminal;
    this.#write = terminal.write;
    terminal.write = (data: string) => {
      this.#bytes += Buffer.byteLength(data);
      this.#write.call(terminal, data);
    };
  }

  /**
   * Call after each frame is written. `newPicture` says whether the frame
   * showed a new picture from Doom.
   */
  frameWritten(newPicture: boolean, now = performance.now()) {
    const bytes = this.#bytes;
    const onlySummary = this.#summaryChanged && !newPicture;
    this.#bytes = 0;
    this.#summaryChanged = false;
    // A frame that only shows the new summary isn't counted, or showing
    // the numbers would change them again, every second
    if (bytes === 0 || onlySummary) return;
    this.#frames.push({ time: now, bytes });
  }

  /** Works out the last second's numbers. Call about once a second. */
  update(now = performance.now()) {
    while (this.#frames.length > 0 && this.#frames[0]!.time <= now - 1000)
      this.#frames.shift();
    const bytes = this.#frames.reduce((sum, frame) => sum + frame.bytes, 0);
    const summary = OutputMeter.#describe(this.#frames.length, bytes);
    if (summary === this.summary) return;
    this.summary = summary;
    this.#summaryChanged = true;
  }

  /** Stops counting, and gives the terminal its own write back */
  stop() {
    this.#terminal.write = this.#write;
  }

  static #describe(fps: number, bytes: number): string {
    return `${fps} fps, ${formatRate(bytes)}`;
  }
}
