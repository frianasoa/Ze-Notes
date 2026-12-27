// The titles of the columns in each kind of file: Word has those of the screen, the others what the setting says.
//   node --test "src/Core/Exporter/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

globalThis.require = createRequire(import.meta.url);
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Html.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/ColumnNames$/ }, () => ({ path: "names", namespace: "stub" }));
        // Nothing after the titles is needed here
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export default { toexport(table, asseen = false) { throw { asseen }; } };",
        }));
      },
    },
  ],
});
const { default: Html } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const asseen = (filename) =>
  Html.start({ cloneNode: () => ({}) }, filename, {}, true).then(
    () => assert.fail("the titles were not looked at"),
    (thrown) => thrown.asseen,
  );

test("only a Word file always has the titles of the screen", async () => {
  for (const name of ["C:\\Notes\\thesis.docx", "/home/me/Thesis.DOCX"]) assert.equal(await asseen(name), true, name);
  for (const ending of ["html", "md", "xls", "xlsx", "zip"]) {
    assert.equal(await asseen(`/home/me/my.docx notes.${ending}`), false, ending);
  }
});
