import { expect, test } from "bun:test";
import { CommandExit } from "mudui/cli";
import { cli } from "../src/cli.ts";

// throw instead of exiting, and keep the output
const output: string[] = [];
cli.exitOverride().configureOutput({
  writeOut: (text) => output.push(text),
  writeErr: (text) => output.push(text),
});

test("--step", () => {
  expect(cli.parse([]).options.step).toBe(1);
  expect(cli.parse(["--step", "5"]).options.step).toBe(5);
  expect(cli.parse(["-s3"]).options.step).toBe(3);
});

test("bad arguments exit with 2", () => {
  expect(() => cli.parse(["--step", "0"])).toThrow(CommandExit);
  expect(output.join("")).toContain("expected a whole number of at least 1");
  expect(() => cli.parse(["--nope"])).toThrow("unknown option '--nope'");
});

test("--help", () => {
  output.length = 0;
  expect(() => cli.parse(["--help"])).toThrow(CommandExit);
  expect(output.join("")).toContain("-s, --step <n>");
});
