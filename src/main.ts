import { render } from "mudui";
import App from "./App.svelte";
import { parseCommandLine } from "./cli.ts";

// prints help or the version and exits for --help and --version, or an error for bad arguments
const options = parseCommandLine();

// Doom draws 35 pictures a second; the app's own limit is above that
const app = render(App, { props: options, fps: 60 });
await app.waitUntilExit();
