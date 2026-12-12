<!--
  @component
  The options menu, opened with M during the game: how the picture is drawn
  and scaled, the tray icon, how keys work, and the sound. Changes apply at once and are saved.
-->
<script lang="ts">
  import {
    KeyHints,
    Modal,
    RadioGroup,
    Slider,
    Switch,
    type KeyEvent,
  } from "mudui";
  import type { ThreeViewStats } from "mudui/three";
  import type { Snippet } from "svelte";
  import type { Options } from "./doom/options.svelte.ts";

  let {
    options,
    stats = null,
    learnedRepeatHold = null,
    keyReleasesAvailable = false,
    soundStatus = "",
    trayProblem = "",
    onclose,
  }: {
    /** The settings, changed in place */
    options: Options;
    /** ThreeView's last numbers, to say what is really used */
    stats?: ThreeViewStats | null;
    /** The repeat hold learned from the terminal, in ms */
    learnedRepeatHold?: number | null;
    /** Whether the terminal reports key releases (kitty keyboard protocol) */
    keyReleasesAvailable?: boolean;
    /** Which audio player plays the sound, or why none does */
    soundStatus?: string;
    /** Why the tray icon can't be shown, if it can't */
    trayProblem?: string;
    onclose: () => void;
  } = $props();

  const diffPatching = $derived(options.frames === "diff");
  const three = $derived(!diffPatching && options.renderer === "three");
  const upscales = $derived(
    three && options.upscaler !== "none" && options.renderSize !== "full",
  );
  const usesReleases = $derived(options.keyReleases && keyReleasesAvailable);

  /** What the picture really goes through, which can differ from what was asked */
  const pictureNote = $derived.by(() => {
    if (diffPatching)
      return "Diff patching draws the picture in text cells, like the rest of the screen, and redraws only the cells that change. It is coarser than a graphics protocol, but sends much less when little moves.";
    if (!three)
      return "The bitmap renderer shows Doom's pixels as they are, without three.js.";
    if (!stats) return "";
    const notes = [`Drawn on ${stats.renderDevice}.`];
    if (options.upscaler === "fsr3" && stats.fsr3Unavailable)
      notes.push(`FSR 1 instead of FSR 3: ${stats.fsr3Unavailable}.`);
    if (!stats.upscaledWith && upscales)
      notes.push("No upscaling needed at this size.");
    return notes.join(" ");
  });

  function closeOnM(event: KeyEvent) {
    if (event.is("m")) {
      event.stopPropagation();
      onclose();
    }
  }
</script>

{#snippet row(label: string, control: Snippet)}
  <box row gap={1}>
    <txt width={20} dim>{label}</txt>
    {@render control()}
  </box>
{/snippet}

<Modal title="Options" width={78} {onclose}>
  <box gap={0} onkeydown={closeOnM}>
    <txt bold color="red">Picture</txt>
    {#snippet frames()}
      <RadioGroup
        direction="row"
        autofocus
        items={[
          { label: "game loop", value: "loop" },
          { label: "diff patching", value: "diff" },
        ]}
        value={options.frames}
        onchange={(value) => (options.frames = value as Options["frames"])}
      />
    {/snippet}
    {@render row("Frames", frames)}

    {#snippet renderer()}
      <RadioGroup
        direction="row"
        disabled={diffPatching}
        items={[
          { label: "three.js", value: "three" },
          { label: "bitmap", value: "bitmap" },
        ]}
        value={options.renderer}
        onchange={(value) => (options.renderer = value as Options["renderer"])}
      />
    {/snippet}
    {@render row("Renderer", renderer)}

    {#snippet device()}
      <RadioGroup
        direction="row"
        disabled={!three}
        items={[
          { label: "GPU (Vulkan)", value: "gpu" },
          { label: "CPU", value: "cpu" },
        ]}
        value={options.gpu ? "gpu" : "cpu"}
        onchange={(value) => (options.gpu = value === "gpu")}
      />
    {/snippet}
    {@render row("Draw on", device)}

    {#snippet upscaler()}
      <RadioGroup
        direction="row"
        disabled={!three}
        items={[
          { label: "FSR 3", value: "fsr3" },
          { label: "FSR 1", value: "fsr1" },
          { label: "bilinear", value: "bilinear" },
          { label: "off", value: "none" },
        ]}
        value={options.upscaler}
        onchange={(value) => (options.upscaler = value as Options["upscaler"])}
      />
    {/snippet}
    {@render row("Upscaling", upscaler)}

    {#snippet size()}
      <RadioGroup
        direction="row"
        disabled={!three}
        items={[
          { label: "Doom's size", value: "doom" },
          { label: "half", value: "half" },
          { label: "full (no upscaling)", value: "full" },
        ]}
        value={options.renderSize}
        onchange={(value) =>
          (options.renderSize = value as Options["renderSize"])}
      />
    {/snippet}
    {@render row("Render size", size)}

    {#snippet sharpness()}
      <Slider
        width={30}
        min={0}
        max={2}
        step={0.1}
        disabled={!upscales}
        value={options.sharpness}
        format={(value) => (value === 0 ? "sharpest" : value.toFixed(1))}
        onchange={(value) => (options.sharpness = value)}
      />
    {/snippet}
    {@render row("FSR sharpening", sharpness)}

    {#snippet frameGeneration()}
      <Switch
        disabled={!three}
        checked={options.frameGeneration}
        onchange={(checked) => (options.frameGeneration = checked)}
      />
    {/snippet}
    {@render row("Frame generation", frameGeneration)}

    {#snippet status()}
      <Switch
        checked={options.showStatus}
        onchange={(checked) => (options.showStatus = checked)}
      />
    {/snippet}
    {@render row("Status line", status)}

    {#snippet trayIcon()}
      <Switch
        checked={options.tray}
        onchange={(checked) => (options.tray = checked)}
      />
    {/snippet}
    {@render row("Tray icon", trayIcon)}

    {#if pictureNote}
      <txt dim wrap="wrap">{pictureNote}</txt>
    {/if}
    {#if options.tray}
      <txt dim wrap="wrap">
        {trayProblem ||
          "The game is shown in the system tray too. Keys still go to the terminal; click the icon to pause."}
      </txt>
    {/if}

    <txt bold color="red" marginTop={1}>Keys</txt>
    {#snippet alwaysRun()}
      <Switch
        checked={options.alwaysRun}
        onchange={(checked) => (options.alwaysRun = checked)}
      />
    {/snippet}
    {@render row("Always run", alwaysRun)}

    {#snippet releases()}
      <Switch
        checked={keyReleasesAvailable && options.keyReleases}
        disabled={!keyReleasesAvailable}
        onchange={(checked) => (options.keyReleases = checked)}
      />
    {/snippet}
    {@render row("Real key releases", releases)}
    <txt dim wrap="wrap">
      {keyReleasesAvailable
        ? "This terminal reports key releases: keys stop as soon as you let go, Ctrl fires, Alt strafes and several keys work at once."
        : "This terminal doesn't report key releases (kitty, Ghostty, WezTerm and foot do), so a key counts as held for a moment after each press:"}
    </txt>

    {#snippet firstHold()}
      <Slider
        width={30}
        min={50}
        max={700}
        step={10}
        disabled={usesReleases}
        value={options.firstHold}
        format={(value) => `${value} ms`}
        onchange={(value) => (options.firstHold = value)}
      />
    {/snippet}
    {@render row("After a press", firstHold)}

    {#snippet learn()}
      <Switch
        disabled={usesReleases}
        checked={options.learnRepeat}
        onText={learnedRepeatHold ? `on: ${learnedRepeatHold} ms` : "on"}
        onchange={(checked) => (options.learnRepeat = checked)}
      />
    {/snippet}
    {@render row("Learn repeat speed", learn)}

    {#snippet repeatHold()}
      <Slider
        width={30}
        min={20}
        max={300}
        step={10}
        disabled={usesReleases || options.learnRepeat}
        value={options.repeatHold}
        format={(value) => `${value} ms`}
        onchange={(value) => (options.repeatHold = value)}
      />
    {/snippet}
    {@render row("After a repeat", repeatHold)}

    <txt bold color="red" marginTop={1}>Sound</txt>
    {#snippet sound()}
      <Switch
        checked={options.sound}
        onchange={(checked) => (options.sound = checked)}
      />
    {/snippet}
    {@render row("Sound effects", sound)}
    <txt dim wrap="wrap">
      {options.sound && soundStatus
        ? soundStatus
        : "The volume is in Doom's menu (Escape, then Options). There is no music yet."}
    </txt>

    <box marginTop={1}></box>
    <KeyHints
      hints={{
        tab: "next",
        "shift+tab": "back",
        "←→": "change",
        "esc / m": "close",
      }}
    />
  </box>
</Modal>
