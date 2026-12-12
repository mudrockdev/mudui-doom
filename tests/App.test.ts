import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { renderTest, type TestRenderer } from "mudui/testing";
import App from "../src/App.svelte";
import type { DoomGame } from "../src/doom/game.svelte.ts";
import { testWad } from "./wad.ts";

const folder = mkdtempSync(join(tmpdir(), "mudui-doom-app-"));
// Keep the test's settings and saves out of the real data folder
process.env.XDG_DATA_HOME = join(folder, "data");
const emptyFolder = mkdtempSync(join(tmpdir(), "mudui-doom-empty-"));

let t: TestRenderer | undefined;
afterEach(() => {
  t?.unmount();
  t = undefined;
});

/** Renders the app with Doom's clock under the test's control */
function renderApp(props: Record<string, unknown> = {}) {
  let game: DoomGame | undefined;
  t = renderTest(App, {
    width: 100,
    height: 30,
    props: {
      renderer: "bitmap",
      manualClock: true,
      ongame: (next: DoomGame) => (game = next),
      ...props,
    },
  });
  return { t, game: () => game };
}

test("without WADs, the picker says where to put one", () => {
  const { t } = renderApp({ wadFolders: [emptyFolder] });
  expect(t.frame()).toContain("No IWADs found");
});

test("a typed path that isn't a WAD gets a clear message", () => {
  const notWad = join(folder, "readme.wad");
  writeFileSync(notWad, "hello");
  const { t } = renderApp({ wadFolders: [emptyFolder] });
  t.type(notWad);
  t.press("Enter");
  expect(t.frame()).toContain("isn't a WAD file");
});

test("a PWAD given as the IWAD shows the problem in the picker", () => {
  const header = Buffer.alloc(12);
  header.write("PWAD", 0, "latin1");
  header.writeInt32LE(12, 8);
  const pwad = join(folder, "mymaps.wad");
  writeFileSync(pwad, header);
  const { t } = renderApp({ iwad: pwad, wadFolders: [emptyFolder] });
  expect(t.frame()).toContain("Doom stopped");
  expect(t.frame()).toContain("mymaps.wad is a PWAD");
});

test.skipIf(!testWad)(
  "the picker lists the WADs it finds and starts the chosen one",
  () => {
    const { t, game } = renderApp({ wadFolders: [dirname(testWad!)] });
    const name = testWad!.split("/").pop()!;
    expect(t.frame()).toContain(name);
    t.press("Enter");
    expect(game()?.status).toBe("running");
    game()!.advance(5);
    // The status line under the picture
    expect(t.frame()).toContain(`bitmap · ${name}`);
  },
);

test.skipIf(!testWad)(
  "when Doom stops with an error, the picker shows why",
  () => {
    const { t, game } = renderApp({
      iwad: testWad,
      doomArgs: ["-playdemo", "nosuchdemo"],
    });
    game()!.advance(5);
    expect(game()!.status).toBe("error");
    const frame = t.frame();
    expect(frame).toContain("Doom stopped");
    expect(frame).toContain("nosuchdemo not found");
    expect(t.app.exited).toBe(false);
  },
);

test.skipIf(!testWad)("quitting from Doom's menu closes the app", () => {
  const { t, game } = renderApp({ iwad: testWad });
  game()!.advance(2);
  t.press("F10");
  game()!.advance(2);
  t.press("y");
  game()!.advance(2);
  expect(game()!.status).toBe("quit");
  t.frame();
  expect(t.app.exited).toBe(true);
});

test.skipIf(!testWad)("Ctrl+C closes the app, and doesn't reach Doom", () => {
  const { t } = renderApp({ iwad: testWad });
  t.press("ctrl+c");
  expect(t.app.exited).toBe(true);
});

test.skipIf(!testWad)(
  "M opens the options menu, which pauses Doom and saves its changes",
  async () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    t.press("m");
    expect(t.frame()).toContain("Options");
    expect(game()!.paused).toBe(true);
    // The second control is the renderer: switch it to three.js and back
    t.press("Tab");
    t.press("ArrowLeft");
    expect(t.frame()).toContain("(●) three.js");
    t.press("ArrowRight");
    t.press("Escape");
    expect(t.frame()).not.toContain("Options");
    expect(game()!.paused).toBe(false);

    t.press("m");
    t.press("m"); // M closes it too
    expect(t.frame()).not.toContain("Renderer");

    await Bun.sleep(10);
    const saved = await Bun.file(
      join(folder, "data/mudui-doom/settings.json"),
    ).json();
    expect(saved.options.renderer).toBe("bitmap");
  },
);

test.skipIf(!testWad)(
  "M in the cheat code idmus goes to Doom, not the menu",
  () => {
    const { t, game } = renderApp({ iwad: testWad, skill: 3 });
    game()!.advance(2);
    t.type("idm");
    expect(t.frame()).not.toContain("Renderer");
  },
);

test.skipIf(!testWad)(
  "with a terminal that reports key releases, keys go straight to Doom",
  () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    // The terminal answers the app's question: it has the kitty keyboard protocol
    t.input("\x1b[?0u");
    t.frame();
    expect(t.terminal.output).toContain("\x1b[>11u");

    // F10 (quit) pressed and released, then y
    t.input("\x1b[21~\x1b[21;1:3~");
    game()!.advance(2);
    t.input("\x1b[121u\x1b[121;1:3u");
    game()!.advance(2);
    expect(game()!.status).toBe("quit");
    t.frame();
    expect(t.app.exited).toBe(true);
    // The terminal's keyboard is back to normal
    expect(t.terminal.output).toContain("\x1b[<u");
  },
);

test.skipIf(!testWad)(
  "the options menu gets ordinary keys, even when the terminal reports key releases",
  () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    t.input("\x1b[?0u");
    t.frame();

    // M, pressed and released in the kitty keyboard protocol
    const before = t.terminal.output.length;
    t.input("\x1b[109u\x1b[109;1:3u");
    expect(t.frame()).toMatch(/Real key releases +━━● on/);
    // Turned off, so the terminal sends Escape and Tab as usual
    expect(t.terminal.output.slice(before)).toContain("\x1b[<u");

    const reopened = t.terminal.output.length;
    t.press("Escape");
    expect(t.frame()).not.toContain("Options");
    expect(t.terminal.output.slice(reopened)).toContain("\x1b[>11u");
  },
);

test.skipIf(!testWad)(
  "without key releases from the terminal, the menu shows them as off",
  () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    t.press("m");
    expect(t.frame()).toMatch(/Real key releases +●━━ off/);
    expect(t.frame()).toContain("doesn't report key releases");
  },
);

test.skipIf(!testWad)(
  "the options menu turns the sound effects off and on, and tests stay silent",
  () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    t.press("m");
    // Tests use Doom's manual clock, which never starts an audio player
    expect(game()!.sound).toBe(false);
    expect(t.frame()).toMatch(/Sound effects +━━● on/);
    expect(t.frame()).toContain("There is no");
    // Back from the first control to the last one, the sound
    t.press("shift+Tab");
    t.press("Space");
    expect(t.frame()).toMatch(/Sound effects +●━━ off/);
  },
);

test.skipIf(!testWad)(
  "diff patching draws the picture in text cells, and redraws nothing while it stands still",
  () => {
    const { t, game } = renderApp({ iwad: testWad, frames: "diff" });
    // Doom's title screen stays still for a few seconds before the demo
    game()!.advance(40);
    expect(t.frame()).toContain("diff patching");
    const [picture] = t.screen().images;
    // Half-block characters only, even where the terminal could show pixels
    expect(picture?.graphics).toBe(false);

    const shown = game()!.picture;
    const written = t.terminal.output.length;
    game()!.advance(20);
    t.frame();
    expect(game()!.picture).toBe(shown);
    // Only the status line may change (its fps); the picture's cells don't
    const output = t.terminal.output.slice(written);
    expect(output).not.toContain("▀");
  },
);

test.skipIf(!testWad)(
  "the options menu switches between the game loop and diff patching",
  () => {
    const { t, game } = renderApp({ iwad: testWad });
    game()!.advance(2);
    expect(t.frame()).toContain("bitmap ·");
    t.press("m");
    expect(t.frame()).toContain("(●) game loop");
    t.press("ArrowRight");
    expect(t.frame()).toContain("(●) diff patching");
    expect(t.frame()).toContain("redraws only the cells that change");
    t.press("Escape");
    game()!.advance(2);
    expect(t.frame()).toContain("diff patching ·");
    // Doom's rate and what really reaches the terminal, side by side
    expect(t.frame()).toMatch(/Doom \d+ fps · terminal \d+ fps, \d+ [KM]?B\/s/);
    expect(game()!.onlyChanges).toBe(true);
  },
);

test.skipIf(!testWad)(
  "the options menu turns the tray icon on, and tests leave the desktop's tray alone",
  async () => {
    // The bitmap renderer in the game loop, so the three.js controls are
    // turned off and Tab skips them: frames, renderer, status line, tray icon
    const { t, game } = renderApp({ iwad: testWad, frames: "loop" });
    game()!.advance(2);
    t.press("m");
    expect(t.frame()).toMatch(/Tray icon +●━━ off/);
    for (let i = 0; i < 3; i++) t.press("Tab");
    t.press("Space");
    expect(t.frame()).toMatch(/Tray icon +━━● on/);
    expect(t.frame()).toContain("shown in the system tray too");

    await Bun.sleep(10);
    const saved = await Bun.file(
      join(folder, "data/mudui-doom/settings.json"),
    ).json();
    expect(saved.options.tray).toBe(true);
  },
);
