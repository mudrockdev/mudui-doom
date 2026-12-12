# mudui-doom

A terminal app built with [Svelte](https://svelte.dev) and [mudui](https://www.npmjs.com/package/mudui).

```sh
bun run dev       # run, restarting on changes
bun start         # run
bun start --help  # command line options, defined in src/cli.ts
bun test          # test
bun run format    # format the code

bun run build           # a single executable for this machine, in dist/
bun run build:linux     # single executables for other platforms
bun run build:windows
bun run build:darwin    # Apple Silicon; `bunx mudui build darwin-x64` for Intel
bun run build:npm       # the npm package's CLI, dist/mudui-doom.js
```

Edit `src/App.svelte` to get started.

## Building

The `build` scripts run `mudui build`, which compiles the `.svelte` files for the terminal and bundles everything into `dist/`. Run `bunx mudui build --help` for every option:

```sh
bunx mudui build linux-arm64 darwin-x64   # any platforms, cross-compiled from this machine
bunx mudui build linux-x64-musl           # Alpine Linux
bunx mudui build --trim                   # leave the parts of Bun the app doesn't use out
```

Next to the executables, `dist/SHASUMS256.txt` lists their SHA-256 hashes. Upload it with them when you publish a release.

### Ahead-of-time compilation

`bun run build:aot` compiles the app to machine code with Bun's new ahead-of-time compiler, so it starts faster and the executable is smaller. It is experimental:

- So far only Bun canary has the compiler. `--bun canary` downloads it once and builds with it; your own Bun stays as it is.
- It only builds for the machine it runs on. Build each platform on that platform, such as in a CI matrix.
- Type errors in `src/` stop the build.

`--bun` also takes a release (`--bun 1.4.5`), a pull request in Bun's repository (`--bun '#12345'`), a commit (`--bun 3f9a1c2`) or the path of a Bun executable.

### A build script

For more control, write `build.ts` and run it with `bun build.ts`:

```ts
import { build } from "mudui/build";

await build({
  targets: ["linux", "darwin", "windows", "npm"],
  aot: false,
  config: { define: { "process.env.DEBUG": "false" } }, // any Bun.build option
});
```

`mudui/build` also exports `bunBuildConfig()`, which returns the `Bun.build` config for a target, to change it and call `Bun.build` yourself.

## Updates

`mudui/update` can check for new versions and update the executable in place. It is optional: add it to `src/main.ts` if you want it.

```ts
import { autoUpdate, githubReleases } from "mudui/update";
import pkg from "../package.json" with { type: "json" };

const updates = autoUpdate({
  name: pkg.name,
  version: pkg.version,
  source: githubReleases({ repo: "you/mudui-doom" }),
});

// … render the app and wait until it exits, then:
await updates.report();
```

It checks at most once a day, in the background. It installs new versions of executables and prints a message after the app exits. Major updates (1.x to 2.0) are only reported, unless you set `allowMajor: true`. Downloads must match the checksums in `SHASUMS256.txt`. You can also add your own check with `verify`, such as a signature.

To publish a release on GitHub, tag it with the version (`v1.2.0`). Then upload the executables from `dist/` and `SHASUMS256.txt`. Releases can also come from the npm registry (`npmRegistry()`), a JSON file on your own server (`jsonManifest()`), or your own source. People can turn the checks off with the `NO_UPDATE_NOTIFIER` environment variable.

## Translations


`mudui/i18n` translates the app with [Paraglide JS](https://paraglidejs.com) and the inlang message format. It is optional: run `bun add -d @inlang/paraglide-js` and follow the [mudui translations guide](https://github.com/mudrockdev/mudui/blob/main/docs/translations.md), or start a new project with `bun create mudui --i18n`. The text on screen updates when the locale changes, and the locale can come from the terminal's language (`LANG`).

## Publishing

`build:npm` bundles the app, mudui and Svelte into one JavaScript file, so the package has no
runtime dependencies. It runs on [Bun](https://bun.sh), so users install it with:

```sh
bun i -g mudui-doom
```

Set `version` in `package.json`, then:

```sh
bun publish     # runs the tests and builds dist/mudui-doom.js first
```

Users without Bun can download a single executable from the `build:*` scripts instead.
