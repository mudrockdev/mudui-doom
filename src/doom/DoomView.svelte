<!--
  @component
  Shows Doom's picture at its 4:3 shape, with black bars around it, and an
  optional status line.

  With the "three" renderer, the picture is a texture on a quad in a three.js
  scene, drawn by ThreeView on the GPU (through Vulkan) where there is one.
  By default it is rendered at about Doom's own size and scaled up to the
  terminal with AMD FSR 1. (FSR 3 combines frames over time, which can smear
  a flat picture that changes every frame; the options menu can turn it on.) The "bitmap" renderer shows the pixels with
  mudui's plain <bitmap>, for terminals or machines where three.js is slow.

  Both of those are the "game loop" frame mode. In the "diff patching" mode
  the picture is painted into the cells with half-block characters, like the
  rest of the UI, so mudui only writes the cells that changed since the last
  frame (and the game skips pictures that didn't change at all).
-->
<script lang="ts">
  import { useApp, type MouseEvent, type RgbaImage } from "mudui";
  import { ThreeView, type ThreeViewStats } from "mudui/three";
  import * as THREE from "three";
  import { onDestroy } from "svelte";
  import type { DoomGame } from "./game.svelte.ts";
  import { OutputMeter } from "./meter.svelte.ts";
  import type { Options } from "./options.svelte.ts";
  import { DOOM_ASPECT, squarePixels, type Renderer } from "./picture.ts";
  import { SCREEN_HEIGHT, SCREEN_WIDTH } from "./engine.ts";

  let {
    game,
    options,
    wadName = "",
    onstats,
  }: {
    game: DoomGame;
    /** The renderer, upscaling and the other settings from the options menu */
    options: Options;
    /** Shown in the status line */
    wadName?: string;
    /** Called about once a second with ThreeView's numbers */
    onstats?: (stats: ThreeViewStats) => void;
  } = $props();

  const diffPatching = $derived(options.frames === "diff");
  /** The renderer in the game loop mode, or null when diff patching */
  const renderer: Renderer | null = $derived(
    diffPatching ? null : options.renderer,
  );

  const app = useApp();

  // The scene: one quad, 4 wide and 3 tall, textured with Doom's picture
  const texture = new THREE.DataTexture(
    new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT * 4),
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    THREE.RGBAFormat,
  );
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.PlaneGeometry(4, 3);
  // Doom's first row is the top of the picture; textures start at the bottom
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  scene.add(new THREE.Mesh(geometry, material));
  // A perspective camera looking straight at the quad shows it flat, like an
  // orthographic one would, and FSR 3 needs one (for its field of view).
  // ThreeView sets its aspect ratio; the effect below sets its distance.
  const FIELD_OF_VIEW = 30;
  const camera = new THREE.PerspectiveCamera(
    FIELD_OF_VIEW,
    DOOM_ASPECT,
    0.1,
    100,
  );
  camera.position.z = 5;

  // What really reaches the terminal, next to how fast Doom draws. (A frame
  // that only shows the meter's new numbers isn't counted; with three.js,
  // which also draws between Doom's pictures, that can miss one a second.)
  const meter = new OutputMeter(app.terminal);
  let lastPicture: RgbaImage | null = null;
  const stopMeasuring = app.onFrame(() => {
    meter.frameWritten(game.picture !== lastPicture);
    lastPicture = game.picture;
  });
  const meterTimer = setInterval(() => meter.update(), 1000);

  onDestroy(() => {
    stopMeasuring();
    clearInterval(meterTimer);
    meter.stop();
    geometry.dispose();
    material.dispose();
    texture.dispose();
  });

  // The size of the view, in cells
  let columns = $state(0);
  let rows = $state(0);

  /** The view's shape on screen (width / height) */
  const viewAspect = $derived.by(() => {
    const cell = app.cellSize;
    return (columns * cell.width) / Math.max(1, rows * cell.height);
  });

  /** How tall frames are shown, in pixels (like ThreeView works it out) */
  const outputHeight = $derived.by(() => {
    void app.size.columns;
    const cell = app.cellSize;
    if (app.imageProtocol === "blocks") return rows * 2;
    const width = columns * cell.width;
    const height = rows * cell.height;
    const maxPixels = 256_000;
    return (
      height * Math.min(1, Math.sqrt(maxPixels / Math.max(1, width * height)))
    );
  });

  /**
   * The fraction of the shown size to render, before upscaling: about as
   * many rows as Doom's picture has (240 at 4:3), half, or all of them.
   */
  const renderScale = $derived(
    options.renderSize === "full"
      ? 1
      : options.renderSize === "half"
        ? 0.5
        : Math.min(1, 240 / Math.max(1, outputHeight)),
  );

  /** ThreeView's name for the upscaler ("fsr" is FSR 3 where it can run) */
  const upscaler = $derived(
    options.upscaler === "fsr3" ? "fsr" : options.upscaler,
  );

  // Fit the 4:3 quad in the view, with black bars at the sides or above and
  // below: move the camera back until the quad's height (or width) fills it
  $effect(() => {
    if (!Number.isFinite(viewAspect) || viewAspect <= 0) return;
    const halfHeight = viewAspect > DOOM_ASPECT ? 1.5 : 2 / viewAspect;
    camera.position.z =
      halfHeight / Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
  });

  // A new picture from Doom becomes the texture's pixels
  $effect(() => {
    const picture = game.picture;
    if (!picture || renderer !== "three") return;
    texture.image.data = picture.pixels;
    texture.needsUpdate = true;
  });

  const bitmapPicture = $derived(
    renderer !== "three" && game.picture ? squarePixels(game.picture) : null,
  );

  let stats = $state.raw<ThreeViewStats | null>(null);

  const statusText = $derived.by(() => {
    const parts = [`Doom ${game.fps} fps`, `terminal ${meter.summary}`];
    if (renderer === "three" && stats) {
      parts.push(`view ${Math.round(stats.fps)} fps`, stats.renderDevice);
      if (stats.upscaledWith === "fsr3") parts.push("FSR 3");
      else if (stats.upscaledWith === "fsr1") {
        const elsewhere =
          stats.fsrDevice && stats.fsrDevice !== stats.renderDevice;
        parts.push(elsewhere ? `FSR 1 on ${stats.fsrDevice}` : "FSR 1");
      } else if (stats.upscaledWith) parts.push(stats.upscaledWith);
      if (stats.frameGeneration) parts.push("frame generation");
      parts.push(
        `${stats.renderWidth}×${stats.renderHeight} → ${stats.outputWidth}×${stats.outputHeight}`,
      );
    } else if (renderer === "bitmap") {
      parts.push("bitmap");
    } else {
      parts.push("diff patching");
    }
    if (wadName) parts.push(wadName);
    parts.push("M: options");
    return parts.join(" · ");
  });

  function mouseDown(event: MouseEvent) {
    game.mouseButton(event.button, true);
  }

  function mouseUp(event: MouseEvent) {
    game.mouseButton(event.button, false);
  }
</script>

<box grow bg="black" onmousedown={mouseDown} onmouseup={mouseUp}>
  {#if renderer === "three"}
    <ThreeView
      {scene}
      {camera}
      grow
      fps={35}
      {renderScale}
      {upscaler}
      gpu={options.gpu}
      sharpness={options.sharpness}
      frameGeneration={options.frameGeneration}
      onlayout={(event) => {
        columns = event.contentWidth;
        rows = event.contentHeight;
      }}
      onstats={(next) => {
        stats = next;
        onstats?.(next);
      }}
    />
  {:else}
    <!-- graphics={false} keeps the picture in the cells while diff patching -->
    <bitmap
      src={bitmapPicture}
      graphics={!diffPatching}
      fit="contain"
      grow
      width="100%"
    />
  {/if}
</box>
{#if options.showStatus}
  <txt dim wrap="truncate">{statusText}</txt>
{/if}
