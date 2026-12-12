<!--
  @component
  Chooses the game to play: an IWAD found on this computer or typed in, and
  PWADs (maps and mods) to load on top. Shown when no IWAD was given on the
  command line, and after Doom stops with an error.
-->
<script lang="ts">
  import {
    KeyHints,
    MultiSelect,
    Panel,
    Select,
    TextInput,
    type SelectItem,
  } from "mudui";
  import { dirname } from "path";
  import { untrack } from "svelte";
  import { findWads, readWad, WadError, type WadInfo } from "./doom/wad.ts";

  let {
    initialIwad,
    initialPwads = [],
    problem = null,
    log = [],
    folders,
    onstart,
  }: {
    /** The IWAD to highlight, such as the one chosen last time */
    initialIwad?: string;
    initialPwads?: string[];
    /** Why the last game stopped, shown above the choices */
    problem?: string | null;
    /** Doom's last lines of output, shown with the problem */
    log?: string[];
    /** Where to look for WADs (default: the usual folders) */
    folders?: string[];
    onstart: (choice: { iwad: string; pwads: string[] }) => void;
  } = $props();

  // The folders are searched once, when the picker opens
  let wads = $state.raw<WadInfo[]>(untrack(() => findWads(folders)));
  const iwads = $derived(wads.filter((wad) => wad.kind === "IWAD"));
  const pwads = $derived(wads.filter((wad) => wad.kind === "PWAD"));

  // The highlighted IWAD: the one asked for, if it was found, or the first
  let iwad = $state(
    untrack(() =>
      iwads.some((wad) => wad.path === initialIwad)
        ? initialIwad!
        : (iwads[0]?.path ?? ""),
    ),
  );
  let chosenPwads = $state<string[]>(
    untrack(() =>
      initialPwads.filter((path) => wads.some((wad) => wad.path === path)),
    ),
  );
  let path = $state("");
  let pathProblem = $state("");

  function describe(wad: WadInfo): SelectItem<string> {
    return {
      label: wad.name,
      value: wad.path,
      hint: `${wad.game ?? `${wad.maps.length} maps`} · ${dirname(wad.path)}`,
    };
  }

  function start() {
    if (iwad) onstart({ iwad, pwads: chosenPwads });
  }

  /** A typed path: an IWAD starts the game, a PWAD is added to the list, checked */
  function openPath(text: string) {
    pathProblem = "";
    if (!text.trim()) return;
    try {
      const wad = readWad(text.trim());
      if (!wads.some((known) => known.path === wad.path)) wads = [...wads, wad];
      if (wad.kind === "IWAD") {
        iwad = wad.path;
        start();
      } else {
        if (!chosenPwads.includes(wad.path))
          chosenPwads = [...chosenPwads, wad.path];
        path = "";
      }
    } catch (error) {
      pathProblem = error instanceof WadError ? error.message : String(error);
    }
  }
</script>

<box padding="1 2" gap={1} grow>
  <txt bold color="red">mudui-doom</txt>

  {#if problem}
    <Panel title="Doom stopped" borderColor="red">
      <txt color="red">{problem}</txt>
      {#each log.slice(-6) as line, i (i)}
        <txt dim wrap="truncate">{line}</txt>
      {/each}
    </Panel>
  {/if}

  <Panel title="Game (IWAD)" accent="red">
    {#if iwads.length > 0}
      <Select
        items={iwads.map(describe)}
        bind:value={iwad}
        onselect={start}
        autofocus
        height={6}
      />
    {:else}
      <txt
        >No IWADs found. Put one (such as doom.wad, doom2.wad or freedoom1.wad)
        in the</txt
      >
      <txt
        >current folder, in wad/, or in ~/.local/share/doom, or type its path
        below.</txt
      >
    {/if}
  </Panel>

  {#if pwads.length > 0}
    <Panel title="Maps and mods to load on top (PWADs)" accent="red">
      <MultiSelect
        items={pwads.map(describe)}
        bind:value={chosenPwads}
        onsubmit={start}
        height={5}
      />
    </Panel>
  {/if}

  <Panel title="Another WAD file" accent="red">
    <TextInput
      bind:value={path}
      placeholder="path to a .wad file, then Enter"
      onsubmit={openPath}
      autofocus={iwads.length === 0}
    />
    {#if pathProblem}
      <txt color="red">{pathProblem}</txt>
    {/if}
  </Panel>

  <KeyHints
    hints={{
      "↑↓": "choose",
      enter: "play",
      space: "toggle a PWAD",
      tab: "next box",
      "ctrl+c": "quit",
    }}
  />
</box>
