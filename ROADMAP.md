# Roadmap

The goal: play id Software's Doom in the terminal, as a mudui app.

- The engine is the original source, linuxdoom 1.10, in the `doom/` submodule. We never edit it in place. Our changes are a patch file applied to a copy.
- Bun compiles the engine when the app starts, with `cc()` from `bun:ffi` (Bun's built-in TinyCC). There is no separate build step and no compiler to install.
- Each frame Doom draws (320×200, 256 colors) becomes a texture in a three.js scene, shown by `ThreeView` from `mudui/three`. It is drawn on the GPU through Vulkan where there is one, and scaled up to the terminal with AMD FSR.
- WADs come from the command line or from a picker in the app. No WAD files ship with the app.

```
 doom/linuxdoom-1.10 ──┐
 engine/doom.patch ────┼─► engine copy ─► cc() ─► native code in the Bun process
 engine/*.c (system) ──┘                              │
                                                      │ RGBA frame, 35 times a second
 keys and mouse ─► src/doom/input.ts ─► Doom events   ▼
                                     ThreeView (three.js quad, FSR) ─► terminal
```

## Phase 0: groundwork (done)

- [x] Add the Doom source as a git submodule in `doom/`
- [x] License the project under GPL-2.0, the same license as id's release
- [x] Check `cc()` on Linux: it compiles C that uses the system's headers, with varargs and floats, in a few milliseconds
- [x] Find what `cc()` lacks:
  - TinyCC has no `alloca`. Doom uses it in two places, so we replace it with `malloc`.
  - Inside a compiled single executable, TinyCC can't read the embedded source files. We will copy them to a cache folder first (phase 5).
  - `cc()` compiles one file, so `doom.c` includes all the others. Names that two files both used are renamed per file (`rcsid`, and `anim_t`, `anims` and `time` in `wi_stuff.c`), and the door types `close` and `open` became `vld_close` and `vld_open`.
  - In TinyCC code, `malloc` and `free` are Bun's own allocator, not the C library's. Memory from C library functions such as `strdup` must not be freed with `free`.
  - Bun's TinyCC lacks `float.h`, so the engine is compiled without `LINUX` (which would include `values.h`).
  - Two bugs in the original code broke the heap: a path buffer one byte too short in `IdentifyVersion`, and the list of sprite names missing its `NULL` at the end.

## Phase 1: the engine runs without a screen (done)

- [x] `engine/doom.patch`, our changes to the original source:
  - one frame per call (`D_RunFrame`) instead of a loop that never returns, so Bun's event loop keeps running
  - the screen wipe ("melt") drawn one step per frame instead of in a blocking loop
  - the demos in 1.9 IWADs play (1.10 refuses them, but the format is the same)
  - W, A, S and D move like the arrow keys, while the letters still reach the cheat codes
  - higher renderer limits (visplanes, drawsegs, sprites), so bigger maps don't stop the game
  - fixes for 64-bit pointers. linuxdoom assumes 32-bit: the texture table read from the WAD has a pointer field, the config code keeps strings in `int`s, and savegames turn pointers into `int`s.
  - `-iwad <file>`, `-config <file>` and a save folder, instead of looking in the current folder and `$HOME`
- [x] `engine/*.c`, the system layer that replaces linuxdoom's X11, sound and network code:
  - video: palette and gamma, and the frame converted to RGBA for the host
  - time: Doom's 35 tics a second from a monotonic clock
  - errors: `I_Error` and quitting must not call `exit()`, which would close the whole app. They jump back to the host with the message (`setjmp`/`longjmp`), and the engine is marked as stopped.
  - output: Doom's `printf` goes to a log the app can show, not into the terminal UI
  - sound and network: do nothing for now (single player, silent)
- [x] `src/doom/engine.ts`: copies the sources and the patch to a cache folder, compiles them with `cc()`, and wraps the result in a small API (`start`, `frame`, `postEvent`, `pixels`, `log`)
- [x] Tests: start the engine with the WAD in `wad/`, run frames, check that the title screen has the expected size and isn't empty. Tests that need a WAD are skipped when there is none.

## Phase 2: the picture (done)

- [x] `DoomView.svelte`: a three.js scene with one quad, textured with the frame (`DataTexture`, nearest filtering), shown by `ThreeView`
- [x] Keep Doom's 4:3 shape (its pixels are not square), with black bars around it
- [x] Render at about Doom's own size and scale up with FSR 1. FSR 3 combines frames over time, which smears a flat picture that changes every frame.
- [x] `--renderer bitmap` to draw with mudui's plain `<bitmap>` instead, for terminals or machines where three.js is slow, and for tests
- [x] A status line with frame rate, render device and the WAD, which can be turned off

## Phase 3: controls (done)

Terminals report key presses but not releases. A key counts as held for a short time after its last press, longer after the first press, so the terminal's key repeat takes over without a gap.

- [x] Map keys to Doom: arrows, WASD, Enter, Escape, Space (use), F (fire), Tab (map), 1 to 7, F1 to F12, Y and N, and letters for cheats and save names
- [x] Shift with a movement key runs. Add an "always run" option.
- [x] The mouse: left button fires (mudui reports button presses and releases), right button uses
- [x] Ctrl+C always quits, even when Doom has stopped responding
- [x] Real key releases through the kitty keyboard protocol (kitty, Ghostty, WezTerm, foot). The app reads the terminal's input itself, since mudui's parser drops these sequences. Moving and turning at the same time works there.
- [x] Without key releases, learn the terminal's key repeat interval, so keys stop soon after they are let go
- [x] An options menu on M for the picture (renderer, GPU or CPU, FSR 3, FSR 1, render size, sharpening, frame generation) and the keys, saved with the other settings

## Phase 4: loading WADs (done)

- [x] Command line:
  - `mudui-doom [iwad]` and `--iwad <file>`
  - `--file <pwad...>` for maps and mods
  - `--warp <map>` and `--skill <1-5>`
  - anything after `--` is passed to Doom unchanged
- [x] Read a WAD's header and lump names to tell an IWAD from a PWAD, and which game it is (Doom shareware, registered or Ultimate, Doom II, Final Doom)
- [x] A picker in the app, shown when no IWAD was given:
  - lists WADs from the current folder, `wad/`, `DOOMWADDIR`, `DOOMWADPATH`, `~/.local/share/doom`, `/usr/share/games/doom` and `/usr/share/doom`, with the game each one is
  - a text box for any other path
  - choosing PWADs to load on top
  - remembers the last choice
- [x] Clear messages for a missing file, a file that isn't a WAD, or a PWAD given as the IWAD
- [x] Saves and settings in `~/.local/share/mudui-doom/` (or `$XDG_DATA_HOME`), with saves kept apart for each IWAD
- [x] When Doom stops with an error, show the message and go back to the picker instead of closing the app

## Phase 5: packaging

- [x] Embed the engine sources in the executable from `mudui build`, and copy them to a cache folder (named after their hash) before compiling. A Bun macro (`src/doom/sources.ts`) puts them in the code, so the npm package has them too.
- [ ] Check macOS (needs Xcode's command line tools for the C headers). Not tried yet: needs a Mac.
- [ ] Find out whether Bun's `cc()` works on Windows. Not tried yet: needs Windows.
- [x] Document what players need: Bun or the executable, the C headers (`glibc-devel` or `libc6-dev` on Linux), and a WAD
- [ ] Later: drop the need for system C headers by declaring the few C library functions Doom uses ourselves

## Phase 6: sound

- [x] Sound effects: mix Doom's 11 kHz samples in the engine, and play them through an audio player on the system (`pw-play`, `pacat`, `aplay` or SoX's `play`), since Bun has no audio output of its own. `afplay` can only play files, so macOS needs SoX.
  - The app writes the mix about 50 ms ahead as time passes. After a pause it starts again from now instead of catching up.
  - When a player stops (no sound server, for example), the next one is tried. The options menu says which one plays, or why none does.
  - Not done: the goodbye sound when quitting is cut off, since Doom's three-second wait would freeze the app.
- [ ] Music: convert MUS to MIDI and play it with an OPL (AdLib) emulator. This is the biggest piece of work here.

## Ideas

- A three.js renderer that draws the levels as real 3D geometry, instead of showing Doom's own picture on a quad
