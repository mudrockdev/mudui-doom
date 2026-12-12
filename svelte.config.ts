// For editors and svelte-check: these components render to the terminal.
import type { CompileOptions } from "svelte/compiler";

export default {
  compilerOptions: {
    runes: true,
    experimental: { customRenderer: "mudui/renderer" },
  } satisfies CompileOptions,
};
