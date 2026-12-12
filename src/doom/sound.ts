// Plays Doom's sound effects. Bun has no audio output of its own, so the
// engine's mix goes through a pipe to an audio player on the system, as raw
// 16-bit stereo samples.
//
// The mix is written a little ahead of time (LEAD_MS), as time passes. When
// the app falls behind, for example while the options menu pauses the game,
// the player runs out and plays silence, and writing starts again from now.

/** An audio player that reads raw samples from its input */
export interface SoundPlayer {
  name: string;
  command: string[];
}

/** How far ahead of time the mix is written, in ms. More is steadier but later. */
export const LEAD_MS = 50;

/** The players to try, best first, for 16-bit stereo samples at `rate` */
export function soundPlayers(rate: number): SoundPlayer[] {
  return [
    {
      // PipeWire, on most Linux desktops now
      name: "pw-play",
      command: [
        "pw-play",
        "--raw",
        "--format=s16",
        `--rate=${rate}`,
        "--channels=2",
        "--latency=20ms",
        "-",
      ],
    },
    {
      // PulseAudio, or PipeWire's stand-in for it
      name: "pacat",
      command: [
        "pacat",
        "--playback",
        "--raw",
        "--format=s16le",
        `--rate=${rate}`,
        "--channels=2",
        "--latency-msec=40",
        "--client-name=mudui-doom",
      ],
    },
    {
      // ALSA, on Linux without a sound server
      name: "aplay",
      command: [
        "aplay",
        "-q",
        "-t",
        "raw",
        "-f",
        "S16_LE",
        "-r",
        String(rate),
        "-c",
        "2",
        "--buffer-time=60000",
        "-",
      ],
    },
    {
      // SoX, which also works on macOS (afplay can only play files)
      name: "play",
      command: [
        "play",
        "-q",
        "-t",
        "raw",
        "-r",
        String(rate),
        "-e",
        "signed",
        "-b",
        "16",
        "-c",
        "2",
        "-",
      ],
    },
  ];
}

/** The players from soundPlayers() that are installed */
export function installedSoundPlayers(
  rate: number,
  which: (name: string) => string | null = Bun.which,
): SoundPlayer[] {
  return soundPlayers(rate).filter((player) => which(player.name) !== null);
}

export const NO_PLAYER_MESSAGE =
  "No audio player found. Install PipeWire (pw-play), PulseAudio (pacat), ALSA (aplay) or SoX (play) to hear the sound.";

/** A running audio player */
export interface AudioPipe {
  write(samples: Int16Array): void;
  /** Stops the player */
  close(): void;
  /** Resolves when the player stops, with the last thing it printed */
  exited: Promise<{ code: number; output: string }>;
}

/** Starts an audio player, with its input as a pipe */
export function spawnPlayer(command: string[]): AudioPipe {
  const player = Bun.spawn(command, {
    stdin: "pipe",
    stdout: "ignore",
    stderr: "pipe",
  });
  // Read what it prints as it goes, so a full pipe never blocks it (aplay
  // complains each time it runs out of samples). Keep the end, which says
  // why it stopped.
  let output = "";
  const reading = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of player.stderr) {
      output = (output + decoder.decode(chunk, { stream: true })).slice(-2000);
    }
  })().catch(() => {});

  return {
    write(samples) {
      try {
        player.stdin.write(
          new Uint8Array(
            samples.buffer,
            samples.byteOffset,
            samples.byteLength,
          ),
        );
        player.stdin.flush();
      } catch {
        // The player stopped. exited says so.
      }
    },
    close() {
      try {
        player.stdin.end();
      } catch {
        // Already closed
      }
      player.kill();
    },
    exited: player.exited.then(async (code) => {
      await reading;
      return { code, output: output.trim() };
    }),
  };
}

export interface SoundOutputOptions {
  /** Frames (left and right samples) a second */
  rate: number;
  /** Mixes the next frames of sound */
  mix: (frames: number) => Int16Array;
  /** The players to try, in order (default: the installed ones) */
  players?: SoundPlayer[];
  /** Starts a player (default: spawnPlayer) */
  spawn?: (command: string[]) => AudioPipe;
  /** Called when the status text changes */
  onstatus?: (status: string) => void;
}

/** Sends the engine's sound to an audio player as time passes */
export class SoundOutput {
  /** Which player is playing the sound, or why none is */
  status = "";
  #options: SoundOutputOptions;
  #players: SoundPlayer[];
  #pipe: AudioPipe | null = null;
  /** The time, in ms, up to which sound has been written */
  #writtenUntil = -Infinity;
  #stopped = false;

  constructor(options: SoundOutputOptions) {
    this.#options = options;
    this.#players = [
      ...(options.players ?? installedSoundPlayers(options.rate)),
    ];
    this.#startNext("");
  }

  /** Whether a player is running */
  get playing(): boolean {
    return this.#pipe !== null;
  }

  /** Writes the sound up to a little after `now` (in ms, from performance.now()) */
  feed(now: number) {
    const pipe = this.#pipe;
    if (!pipe) return;
    // Behind, after a pause or a slow frame: start again from now
    if (this.#writtenUntil < now) this.#writtenUntil = now;
    const frames = Math.floor(
      ((now + LEAD_MS - this.#writtenUntil) * this.#options.rate) / 1000,
    );
    if (frames <= 0) return;
    const samples = this.#options.mix(frames);
    if (samples.length === 0) return;
    pipe.write(samples);
    this.#writtenUntil += ((samples.length / 2) * 1000) / this.#options.rate;
  }

  /** Stops the player. The output can't be used afterwards. */
  stop() {
    this.#stopped = true;
    this.#pipe?.close();
    this.#pipe = null;
  }

  /** Starts the next player on the list. `problem` says why the last one stopped. */
  #startNext(problem: string) {
    const player = this.#players.shift();
    if (!player) {
      this.#setStatus(problem ? `No sound: ${problem}` : NO_PLAYER_MESSAGE);
      return;
    }
    let pipe: AudioPipe;
    try {
      pipe = (this.#options.spawn ?? spawnPlayer)(player.command);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#startNext(`${player.name} didn't start (${message}).`);
      return;
    }
    this.#pipe = pipe;
    this.#writtenUntil = -Infinity;
    this.#setStatus(`Playing through ${player.name}.`);
    void pipe.exited.then(({ code, output }) => {
      if (this.#stopped || this.#pipe !== pipe) return;
      this.#pipe = null;
      const lastLine = output.split("\n").pop()?.trim();
      this.#startNext(
        `${player.name} stopped (exit code ${code})${lastLine ? `: ${lastLine}` : "."}`,
      );
    });
  }

  #setStatus(status: string) {
    this.status = status;
    this.#options.onstatus?.(status);
  }
}
