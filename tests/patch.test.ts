import { expect, test } from "bun:test";
import { applyFilePatch, applyPatch, parsePatch } from "../src/doom/patch.ts";

const patch = `diff -ruN a/hello.c b/hello.c
--- a/hello.c
+++ b/hello.c
@@ -2,3 +2,4 @@
 int a;
-int b;
+long b;
+int c;
 int d;
`;

test("reads the files and changes in a patch", () => {
  const files = parsePatch(patch);
  expect(files).toHaveLength(1);
  expect(files[0]!.path).toBe("hello.c");
  expect(files[0]!.hunks[0]!.lines).toEqual([
    " int a;",
    "-int b;",
    "+long b;",
    "+int c;",
    " int d;",
  ]);
});

test("applies a change", () => {
  const original = "// hello\nint a;\nint b;\nint d;\n";
  expect(applyFilePatch(original, parsePatch(patch)[0]!)).toBe(
    "// hello\nint a;\nlong b;\nint c;\nint d;\n",
  );
});

test("applies a change that moved a few lines", () => {
  const original = "// hello\n// two more\n// lines\nint a;\nint b;\nint d;\n";
  expect(
    applyPatch(new Map([["hello.c", original]]), patch).get("hello.c"),
  ).toBe("// hello\n// two more\n// lines\nint a;\nlong b;\nint c;\nint d;\n");
});

test("says which file doesn't fit the patch", () => {
  expect(() => applyFilePatch("int x;\n", parsePatch(patch)[0]!)).toThrow(
    "The patch for hello.c doesn't fit",
  );
});
