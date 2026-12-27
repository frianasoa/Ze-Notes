// The Excel file: a cell never has more than Excel can open.
//   node --test "src/Core/Exporter/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `export { default as Xlsx } from "./Xlsx";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^exceljs$|\/(HtmlElements|exports|plan)$/ }, ({ path }) => ({
          path,
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: `export default { isMarkedField: (cell) => cell.marked };
            export const spans = () => [];
            export const isTitleRow = () => false;
            export const split = () => null;
            export const sheetNames = () => [];`,
        }));
      },
    },
  ],
});
const { Xlsx } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

/** What is written in the cells of a table of one row. */
function filled(...cells) {
  const written = [];
  Xlsx.fill({ getCell: (_, column) => (written[column - 1] ??= {}) }, { rows: [{ cells }] });
  return written.map(({ value }) => value);
}
const cell = (text, marked) => ({ marked, textContent: text, childNodes: [{ nodeType: 3, textContent: text }] });

test("a cell too long for Excel is cut, and says so", () => {
  const [marked, notes] = filled(cell("a".repeat(40000), true), cell("b".repeat(32768), false));
  for (const text of [marked, notes]) {
    assert.equal(text.length, 32767);
    assert.match(text, /[ab]\n\[Cut: .*\]$/);
  }
});

test("a cell that Excel can hold is whole", () => {
  assert.deepEqual(filled(cell("a".repeat(32767), true), cell("short", false)), ["a".repeat(32767), "short"]);
});
