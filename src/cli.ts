import { command } from "mudui/cli";
import pkg from "../package.json" with { type: "json" };

/** A whole number of at least 1; throwing rejects the value with this message */
function positive(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1)
    throw new Error("expected a whole number of at least 1");
  return n;
}

export const cli = command(pkg.name)
  .description("A terminal app built with Svelte and mudui")
  .version(pkg.version)
  .option("-s, --step <n>", "how much each press adds", {
    default: 1,
    parse: positive,
  })
  .addHelpText("after", "Keys:\n  enter  increment\n  q      quit");
