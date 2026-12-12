# mudui-doom

Play id Software's Doom in the terminal. The engine is the original source (linuxdoom 1.10), compiled when the app starts by Bun's built-in C compiler. The picture is drawn with [three.js](https://threejs.org) through [mudui](https://www.npmjs.com/package/mudui): on the GPU where there is one, and scaled up to the terminal with AMD FSR.

![Doom's first level in the terminal, with the status line underneath](images/in_game.png)

## What you need

- [Bun](https://bun.sh) 1.4.5 or newer, or a single executable from `bun run build`
- The C headers of your system, which the engine is compiled against:
  - Fedora: `sudo dnf install glibc-devel`
  - Debian and Ubuntu: `sudo apt install libc6-dev`
  - Alpine: `apk add musl-dev`
  - macOS: `xcode-select --install` (not tried yet)
- A WAD: the game's data. None ship with the app. Use `doom.wad`, `doom2.wad`, `tnt.wad` or `plutonia.wad` from a copy of the game, the shareware `doom1.wad`, or the free [Freedoom](https://freedoom.github.io) WADs.
- For sound, an audio player that can read raw audio: `pw-play` (PipeWire), `pacat` (PulseAudio), `aplay` (ALSA) or `play` (SoX, also on macOS). Most Linux desktops have one already. Without one, the game is silent.
- A terminal with a graphics protocol (kitty, Ghostty, WezTerm, iTerm2, or one with sixel) shows real pixels. Other terminals, and tmux, show half-block characters.

## Playing

```sh
bun start                          # pick a WAD
bun start doom2.wad                # play a game
bun start doom2.wad --file maps.wad --warp MAP07 --skill 4
bun start doom.wad -- -fast -nomonsters    # anything after -- goes to Doom
bun start --help                   # every option
```

Without an IWAD, a picker lists the WADs in the current folder, `wad/`, `$DOOMWADDIR`, `$DOOMWADPATH`, `~/.local/share/doom`, `/usr/share/games/doom` and `/usr/share/doom`. You can also type a path, and choose PWADs (maps and mods) to load on top. It remembers the last choice. When Doom stops with an error, the picker shows why.

| Key                | Does                              |
| ------------------ | --------------------------------- |
| arrows, W A S D    | move and turn (with Shift to run) |
| F, left click      | fire                              |
| Space, right click | use: open doors, press switches   |
| 1 to 7             | choose a weapon                   |
| Tab                | map                               |
| Escape             | Doom's menu                       |
| M                  | options                           |
| Ctrl+C             | quit at once                      |

The cheat codes work too.

Terminals that speak the kitty keyboard protocol (kitty, Ghostty, WezTerm, foot) report when a key is let go. There, keys stop at once, several keys work together (move and turn), Ctrl fires and Alt strafes.

Other terminals report only presses. There a key counts as held for a moment after its last press: 220 ms after the first press, long enough for the terminal's key repeat to start, then about twice the repeat interval, which the game learns as you hold a key. Moving and turning at the same time doesn't work there, because the terminal only repeats the last key held.

M opens the options, which pause the game:

- Picture: the game loop or diff patching (see below); three.js or the plain bitmap renderer; GPU or CPU; FSR 3, FSR 1, bilinear or no upscaling; render at Doom's size, half the window or the full window; FSR sharpening; frame generation; the status line; the tray icon.
- Keys: always run; real key releases; and, without them, how long a key counts as held.
- Sound: sound effects on or off, and which audio player plays them. The volume is in Doom's own menu.

![The options menu, open over the game](images/in_settings.png)

The game loop sends every one of Doom's pictures to the terminal through a graphics protocol. Diff patching instead draws the picture in text cells with half-block characters, like the rest of the screen. Only the cells that changed are written, and a picture that didn't change at all is skipped. It is coarser, but sends much less when little moves, which helps over SSH or in slow terminals.

The tray icon option shows the game in the system tray as well, shrunk to a 64×64 icon. Keys still go to the terminal, so you can play while watching the tray. A click on the icon pauses the game, and its menu can pause or quit. Linux needs a desktop with a StatusNotifierItem tray (KDE Plasma, COSMIC, XFCE, Cinnamon and most others; GNOME needs the AppIndicator extension). Over SSH there is no tray.

The status line shows how fast Doom draws, and how many frames a second and how many bytes really reach the terminal.

The options are saved, and these command line options override them:

- `--frames diff` draws with diff patching instead of the game loop.
- `--renderer bitmap` draws with mudui's plain `<bitmap>` instead of three.js, for terminals or machines where three.js is slow.
- `--no-status` hides the status line (frame rates, where the picture is drawn, and the WAD).
- `--always-run` runs without holding Shift.
- `--no-sound` turns the sound effects off.
- `--tray` shows the game in the system tray icon too.

Saves and Doom's settings are kept in `~/.local/share/mudui-doom/` (or `$XDG_DATA_HOME/mudui-doom/`), with saves apart for each IWAD.

There is no music yet, and no multiplayer.

## How it works

```
 doom/linuxdoom-1.10 ──┐
 engine/doom.patch ────┼─► cache/ ─► cc() ─► native code in the Bun process
 engine/*.c (system) ──┘                              │
                                                      │ RGBA picture, 35 times a second
 keys and mouse ─► src/doom/input.ts ─► Doom events   ▼
                                     ThreeView (three.js quad, FSR) ─► terminal
```

- `doom/`: id's source, a git submodule. It is never changed.
- `engine/doom.patch`: our changes to it. Doom runs one frame per call instead of looping forever; the screen wipe runs a step per frame; it takes `-iwad`, `-savedir` and `-config`; the IWADs' version 1.9 demos play; W, A, S, D and F work like the arrows and fire; the renderer's limits are higher; and there are fixes for 64-bit systems and for bugs in the original code that broke the heap.
- `engine/*.c`: the system layer that replaces linuxdoom's X11, sound and network code. `host.c` has the functions Bun calls. Errors and quitting jump back to Bun (`longjmp`) instead of calling `exit()`, which would close the whole app.
- `src/doom/sources.ts`: applies the patch and puts everything in one C file. It runs as a Bun macro, so the sources end up inside single executables and the npm package.
- `src/doom/engine.ts`: writes the sources to a folder named after their hash (`cache/` when running from this repository, `~/.cache/mudui-doom` otherwise), compiles them with `cc()` from `bun:ffi` (TinyCC, a few milliseconds), and wraps the result. Each game compiles a fresh engine, since Doom keeps its state in global variables.
- `src/doom/game.svelte.ts`: runs the engine on a timer and keeps its picture, status and log for the UI.
- `engine/i_sound.c` and `src/doom/sound.ts`: the sound effects. Bun has no audio output, so the engine mixes them (44.1 kHz, 16-bit stereo) and the app writes the mix, about 50 ms ahead, through a pipe to the first audio player it finds.
- `src/doom/DoomView.svelte`: the picture, as a texture on a quad in a three.js scene, rendered at about Doom's size and scaled up with FSR 1 (FSR 3 is in the options). With diff patching, it is a `<bitmap>` drawn in text cells instead.
- `src/doom/meter.svelte.ts`: counts the frames and bytes written to the terminal, for the status line.

## Development

```sh
bun run dev       # run, restarting on changes
bun test          # test
bun run format    # format the code
bun run build     # a single executable for this machine, in dist/
bun run build:npm # the npm package's CLI, dist/mudui-doom.js
```

Tests that need a WAD use the first one in `wad/`, and are skipped when there is none.

To change the engine's patch:

```sh
bun scripts/engine-source.ts edit   # the patched source, in .work/patched
# edit the files in .work/patched
bun scripts/engine-source.ts diff   # writes engine/doom.patch
```

Two things to know about code compiled by Bun's TinyCC: `malloc` and `free` are Bun's own allocator, so memory from C library functions such as `strdup` must not be freed with `free`. And TinyCC has no `alloca`.

## License

GPL-2.0, the license id Software released the Doom source under. See `LICENSE`.
