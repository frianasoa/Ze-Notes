// The Word file: the table is as wide as the page, and a picture never wider than its column.
//   node --test "src/Core/Exporter/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../widths.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { layout, widest, fitted, MARGIN, PAPER } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const columns = (count, ...pictured) => Array.from({ length: count }, (_, i) => pictured.includes(i));

test("the table fills the page, whatever its columns", () => {
  for (const count of [1, 2, 4, 5, 8, 15]) {
    for (const pictured of [[], [0], [0, 1], [...Array(count).keys()]]) {
      const { sideways, columns: widths } = layout(columns(count, ...pictured));
      const room = (sideways ? PAPER.height : PAPER.width) - 2 * MARGIN;
      assert.equal(widths.length, count);
      assert.ok(sum(widths) <= room && sum(widths) > room - 2 * count, `${count}: ${widths}`);
      assert.ok(Math.min(...widths) > 0, `${count}: ${widths}`);
    }
  }
});

test("the page is turned when an upright one is too narrow", () => {
  assert.equal(layout(columns(4)).sideways, false);
  assert.equal(layout(columns(5)).sideways, true);
});

test("a column with a picture is wider, and leaves half of the page to the others", () => {
  const { columns: widths } = layout(columns(8, 7));
  assert.ok(widths[7] > 1.5 * widths[0]);
  const many = layout(columns(12, 0, 1, 2)).columns;
  assert.ok(sum(many.slice(0, 3)) <= sum(many) / 2 + 12);
});

test("a picture is never wider than its column, and keeps its shape", () => {
  const most = widest(layout(columns(8, 7)).columns[7]);
  const { width, height } = fitted(1496, 640, most);
  assert.equal(width, most);
  assert.ok(Math.abs(width / height - 1496 / 640) < 0.02);
  assert.deepEqual(fitted(120, 80, most), { width: 120, height: 80 });
  assert.ok(fitted(500, 4000).height < 600);
});
