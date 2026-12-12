<!--
  @component
  The app: the WAD picker, or the game. When Doom stops with an error, it
  goes back to the picker and shows why. When the player quits Doom, the
  app closes. M opens the options menu during the game. With the tray
  option, the game is shown in the system tray icon too.
-->
<script lang="ts">
  import { useApp, useInput } from "mudui";
  import type { ThreeViewStats } from "mudui/three";
  import { Tray } from "mudui/tray";
  import { onDestroy, untrack } from "svelte";
  import DoomView from "./doom/DoomView.svelte";
  import { DoomGame } from "./doom/game.svelte.ts";
  import {
    DISABLE_KITTY_KEYBOARD,
    ENABLE_KITTY_KEYBOARD,
    hasKittyReply,
    parseKittyKeys,
    QUERY_KITTY_KEYBOARD,
    type KittyKey,
  } from "./doom/kitty.ts";
  import { prepareLaunch, type LaunchChoice } from "./doom/launch.ts";
  import {
    cleanOptions,
    createOptions,
    type FrameMode,
    type Options,
  } from "./doom/options.svelte.ts";
  import { loadSettings, saveSettings } from "./doom/paths.ts";
  import { trayPicture, type Renderer } from "./doom/picture.ts";
  import OptionsMenu from "./OptionsMenu.svelte";
  import WadPicker from "./WadPicker.svelte";

  let {
    iwad,
    pwads = [],
    warp,
    skill,
    doomArgs = [],
    frames,
    renderer,
    showStatus,
    alwaysRun,
    sound,
    tray,
    wadFolders,
    manualClock = false,
    ongame,
  }: {
    /** The IWAD from the command line; without one, the picker is shown */
    iwad?: string;
    pwads?: string[];
    warp?: string;
    skill?: number;
    /** Arguments passed to Doom unchanged */
    doomArgs?: string[];
    /** These replace the saved options when given */
    frames?: FrameMode;
    renderer?: Renderer;
    showStatus?: boolean;
    alwaysRun?: boolean;
    sound?: boolean;
    tray?: boolean;
    /** Where the picker looks for WADs (default: the usual folders) */
    wadFolders?: string[];
    /** For tests: Doom's time only moves when the test says so */
    manualClock?: boolean;
    /** For tests: called with each game that starts */
    ongame?: (game: DoomGame) => void;
  } = $props();

  const app = useApp();
  let settings = $state.raw(loadSettings());

  // The options: saved ones, with the command line's on top
  const options = untrack(() => {
    const initial: Options = cleanOptions(loadSettings().options);
    if (frames !== undefined) initial.frames = frames;
    if (renderer !== undefined) initial.renderer = renderer;
    if (showStatus !== undefined) initial.showStatus = showStatus;
    if (alwaysRun !== undefined) initial.alwaysRun = alwaysRun;
    if (sound !== undefined) initial.sound = sound;
    if (tray !== undefined) initial.tray = tray;
    return createOptions(initial);
  });

  // Save the options when they change in the menu
  let savedOptions = JSON.stringify(options);
  $effect(() => {
    const current = JSON.stringify(options);
    if (current === savedOptions) return;
    savedOptions = current;
    untrack(() => {
      settings = { ...settings, options: JSON.parse(current) };
      saveSettings(settings);
    });
  });

  let game = $state.raw<DoomGame | null>(null);
  let wadName = $state("");
  let problem = $state<string | null>(null);
  let problemLog = $state.raw<string[]>([]);
  let menuOpen = $state(false);
  let viewStats = $state.raw<ThreeViewStats | null>(null);

  /** Tests run without sound, so they never start an audio player */
  const soundOn = $derived(options.sound && !manualClock);

  /** Tests never put an icon on the desktop they run on */
  const trayOn = $derived(options.tray && !manualClock);
  /** Why the tray icon can't be shown, such as over SSH */
  let trayProblem = $state("");
  // Turning the tray off and on again tries again
  $effect(() => {
    if (!trayOn) trayProblem = "";
  });
  const trayIcon = $derived(
    trayOn && game?.picture ? trayPicture(game.picture) : null,
  );

  /** A left click on the tray icon pauses the game, or carries on */
  function toggleTrayPause() {
    if (!game || menuOpen) return;
    game.releaseKeys();
    game.paused = !game.paused;
  }

  function play(choice: LaunchChoice) {
    problem = null;
    let launch;
    try {
      launch = prepareLaunch(choice);
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
      problemLog = [];
      return;
    }
    settings = {
      ...settings,
      iwad: launch.iwad.path,
      pwads: launch.pwads.map((wad) => wad.path),
    };
    saveSettings(settings);
    wadName = [launch.iwad, ...launch.pwads].map((wad) => wad.name).join(" + ");

    const next = new DoomGame({
      args: launch.args,
      alwaysRun: options.alwaysRun,
      manualClock,
      keyTiming: () => options,
      sound: soundOn,
    });
    next.onlyChanges = options.frames === "diff";
    ongame?.(next);
    if (next.start() === "running") game = next;
    else stopped(next);
  }

  function stopped(stoppedGame: DoomGame) {
    game = null;
    menuOpen = false;
    if (stoppedGame.status === "quit") {
      app.exit();
      return;
    }
    problem = stoppedGame.message || "Doom stopped.";
    problemLog = stoppedGame.log;
  }

  // Doom stops on its own when the player quits, or with an error
  $effect(() => {
    if (game && (game.status === "quit" || game.status === "error"))
      stopped(game);
  });

  $effect(() => {
    if (game) game.alwaysRun = options.alwaysRun;
  });

  $effect(() => {
    if (game) game.sound = soundOn;
  });

  // While diff patching, a picture that didn't change isn't shown again
  $effect(() => {
    if (game) game.onlyChanges = options.frames === "diff";
  });

  function openMenu() {
    if (!game) return;
    game.releaseKeys();
    game.paused = true;
    menuOpen = true;
  }

  function closeMenu() {
    menuOpen = false;
    if (game) game.paused = false;
  }

  /**
   * M opens the menu, except as part of the cheat codes "idmus" and
   * "idmypos", which have an M right after "id"
   */
  function wantsMenu(): boolean {
    return game !== null && !game.recentLetters().endsWith("id");
  }

  // Real key releases, through the kitty keyboard protocol. The terminal
  // says whether it has the protocol when asked; while the game is shown
  // (and the menu isn't), every key comes as an escape code, which the app
  // reads from the raw input. mudui ignores those codes.
  let keyReleasesAvailable = $state(false);
  const usingKeyReleases = $derived(
    game !== null && !menuOpen && options.keyReleases && keyReleasesAvailable,
  );

  $effect(() => {
    if (!usingKeyReleases) return;
    const current = game;
    app.terminal.write(ENABLE_KITTY_KEYBOARD);
    kittyKeyboardOn = true;
    return () => {
      app.terminal.write(DISABLE_KITTY_KEYBOARD);
      kittyKeyboardOn = false;
      current?.releaseKeys();
    };
  });

  function onRawInput(data: string) {
    if (hasKittyReply(data)) keyReleasesAvailable = true;
    if (!usingKeyReleases || !game) return;
    for (const key of parseKittyKeys(data)) {
      if (handleAppKey(key)) return;
      game.kittyKey(key);
    }
  }

  /** Ctrl+C and M, which the app uses itself. Returns whether the key was one. */
  function handleAppKey(key: KittyKey): boolean {
    if (key.final !== "u" || key.action !== "press") return false;
    if (key.ctrl && key.code === "c".charCodeAt(0)) {
      app.exit();
      return true;
    }
    if (
      !key.ctrl &&
      !key.alt &&
      key.code === "m".charCodeAt(0) &&
      wantsMenu()
    ) {
      openMenu();
      return true;
    }
    return false;
  }

  const stopListening = app.terminal.onData(onRawInput);
  app.terminal.write(QUERY_KITTY_KEYBOARD);

  // If the app ends without unmounting (a crash), still give the terminal
  // its keyboard back
  let kittyKeyboardOn = false;
  const restoreKeyboard = () => {
    if (kittyKeyboardOn) process.stdout.write(DISABLE_KITTY_KEYBOARD);
  };
  process.once("exit", restoreKeyboard);

  onDestroy(() => {
    stopListening();
    game?.stop();
    process.off("exit", restoreKeyboard);
  });

  // Keys from terminals without key releases
  useInput(
    (event) => {
      if (event.is("m") && wantsMenu()) {
        openMenu();
        event.stopPropagation();
        return;
      }
      if (game?.key(event)) {
        // Tab is Doom's map, not the next focusable element
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { active: () => game !== null && !menuOpen && !usingKeyReleases },
  );

  // With an IWAD from the command line, start at once (only once: the
  // command line doesn't change)
  untrack(() => {
    if (iwad) play({ iwad, pwads, warp, skill, extraArgs: doomArgs });
  });
</script>

{#if game}
  <DoomView
    {game}
    {options}
    {wadName}
    onstats={(stats) => (viewStats = stats)}
  />
  {#if menuOpen}
    <OptionsMenu
      {options}
      stats={viewStats}
      learnedRepeatHold={game.learnedRepeatHold}
      soundStatus={game.soundStatus}
      {keyReleasesAvailable}
      {trayProblem}
      onclose={closeMenu}
    />
  {/if}
  {#if trayIcon && game}
    <Tray
      icon={trayIcon}
      title="mudui-doom"
      tooltip={`Doom: ${wadName}${game.paused ? " (paused)" : ""}`}
      onclick={toggleTrayPause}
      menu={[
        {
          label: "Paused",
          checked: game.paused,
          disabled: menuOpen,
          onclick: toggleTrayPause,
        },
        { separator: true },
        { label: "Quit", onclick: () => app.exit() },
      ]}
      onerror={(error) =>
        (trayProblem = `The tray icon can't be shown: ${error.message}`)}
    />
  {/if}
{:else}
  <WadPicker
    initialIwad={iwad ?? settings.iwad}
    initialPwads={iwad ? pwads : (settings.pwads ?? [])}
    {problem}
    log={problemLog}
    folders={wadFolders}
    onstart={(choice) => play({ ...choice, warp, skill, extraArgs: doomArgs })}
  />
{/if}
