# mudui-doom

A terminal app built with [Svelte 5](https://svelte.dev) and [mudui](https://mudui.mudrock.dev). mudui renders ordinary Svelte components to the terminal instead of the DOM.

## Project configuration

- **Runtime and package manager**: Bun only. Use `bun`, `bun run`, `bun test` and `bunx`. Do not use Node, npm, pnpm or yarn.
- **Language**: TypeScript only. Write `.ts` and `.svelte` files (with `<script lang="ts">`). Do not add `.js`, `.mjs`, `.cjs` or `.jsx` files. The one exception is build output in `dist/`.
- **Built-in modules**: import them without `node:` (`import { tmpdir } from "os"`). The app runs on Bun only.
- **Dependencies**: use Bun's own APIs first, then Node's built-in modules, and add a package only for something big.
- **Modules**: ESM only. Use `import` and `export`, never `require()` or `module.exports`. Import local files with their real extension (`import { cli } from "./cli.ts"`).
- **Svelte**: Svelte 5 with runes (`$state`, `$derived`, `$effect`, `$props`). Do not use Svelte 4 syntax such as `export let` or `$:`.

## Layout

- `src/main.ts`: the entry point. It parses the command line and renders `App`.
- `src/App.svelte`: the root component.
- `src/cli.ts`: command line options, defined with `mudui/cli`.
- `src/WadPicker.svelte`: the picker for IWADs and PWADs.
- `src/doom/`: the engine wrapper (`engine.ts`), the C sources it compiles (`sources.ts`, a Bun macro), the game loop (`game.svelte.ts`), keys (`input.ts`), WAD files (`wad.ts`), and the picture (`DoomView.svelte`).
- `engine/`: our C code. `doom.patch` holds our changes to the original source in `doom/` (a submodule, never edited); the `.c` files are the system layer. Change the patch with `bun scripts/engine-source.ts edit`, then `diff` (see the README).
- `tests/`: tests, run with `bun test`. Tests that need a WAD use the first one in `wad/` and are skipped without one.

- `bunfig.toml`: preloads `mudui/preload`, the Bun plugin that compiles `.svelte` files for the terminal. Keep it, or nothing will render.
- `svelte.config.ts`: tells editors and `svelte-check` that the components use mudui's custom renderer.

## Commands

```sh
bun run dev       # run, restarting on changes
bun start         # run
bun test          # test
bun run format    # format the code
bun run build     # a single executable for this machine, in dist/
bun run build:npm # bundle the CLI into dist/
```

Builds use `mudui build` (see `bunx mudui build --help`). For custom builds, write a `build.ts` that calls `build()` from `mudui/build`. Update checks are optional and come from `mudui/update`; see the README. Translations are optional too: `mudui/i18n` works with Paraglide JS and the inlang message format; see the translations guide in the mudui repository, `docs/translations.md`.

## Writing the UI

- Lay out with `<box>`, a flex container (a column by default; add `row` for a row), and write text with `<txt>`. Nested `<txt>` elements style parts of a line.
- Common attributes: `gap`, `padding`, `grow`, `width`, `height`, `align`, `justify`, `border`, `title`, `color`, `bg`, `bold` and `dim`.
- Sizes are in terminal cells, not pixels, and there is no CSS. Style with attributes.
- Ready-made components come from `"mudui"`: `Panel`, `Button`, `TextInput`, `Select`, `Table`, `Tabs`, `Modal`, `ScrollView`, `KeyHints` and more.

- Handle keys with `useInput((event) => ...)` and check them with `event.is("q")`. Get the app with `useApp()`, for example to call `app.exit()`.
- The API reference lists every component, prop and function: https://mudui.mudrock.dev/api/

## Testing

Render components in a virtual terminal with `mudui/testing`, press keys and check the frame:

```ts
const t = renderTest(App, { width: 40, height: 10 });
t.press("Enter");
expect(t.frame()).toContain("Count: 1");
```

Test behaviour through the screen, as a user would see it. Add a test with every new feature or bug fix.

## Everything should be human readable

Write for a person to read: code, comments, test names, error messages, command line output and commit messages.

- Use plain words and short sentences.
- Pick clear, descriptive names. Avoid abbreviations that are not obvious.
- Error messages say what went wrong and what the person can do about it.
- Keep code simple. Add a comment when the reason for something is not obvious.
