import { render } from "mudui";
import App from "./App.svelte";
import { cli } from "./cli.ts";

// prints help or the version and exits for --help and --version, or an error for bad arguments
const { options } = cli.parse();

const app = render(App, { props: { step: options.step } });
await app.waitUntilExit();
