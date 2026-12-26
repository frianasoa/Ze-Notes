// A table's papers under their subcollections, and where they go in the exports.
//   node --test src/Core/Sections/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../plan.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const { partsOf, once, sheetNames, places } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const id = (row) => row.id;
const rows = [1, 2, 3, 4].map((n) => ({ id: n }));
const section = (name, ...items) => ({ key: name.toUpperCase(), name, items: new Set(items) });

test("a paper of two subcollections is in both, and one of none in a part of its own, the last", () => {
  const parts = partsOf(rows, [section("a", 3, 1), section("b", 1), section("empty", 9)], "Rest", id);
  assert.deepEqual(
    parts.map((p) => [p.key, p.name, p.rows.map(id)]),
    [
      ["A", "a", [1, 3]],
      ["B", "b", [1]],
      ["none", "Rest", [2, 4]],
    ],
  );
  assert.deepEqual(partsOf([], [section("a", 1)], "Rest", id), []);
});

test("one row a paper", () => {
  const first = { id: 1, from: "a" };
  assert.deepEqual(once([first, { id: 2 }, { id: 1, from: "b" }], id), [first, { id: 2 }]);
});

test("sheet names are ones Excel takes, no two alike", () => {
  const long = "A very long name for a subcollection";
  const names = sheetNames(["All", "all", "a/b: [c]?*", "", "???", "History", "'quoted'", long, long]);
  assert.deepEqual(names.slice(0, 7), ["All", "all (2)", "a b c", "Sheet", "Sheet (2)", "History 1", "quoted"]);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  for (const name of names) assert.ok(name.length <= 31 && !/[\\/?*[\]:]/.test(name), name);
});

test("a document a row without sections, as it always was", () => {
  assert.deepEqual(places([{ id: "1" }, { id: "1" }, {}], true), [
    { row: 0, folders: [""] },
    { row: 1, folders: [""] },
    { row: 2, folders: [""] },
  ]);
});

test("with sections a paper has one document, with a copy in each folder when asked", () => {
  const table = [{ section: "a" }, { id: "1" }, { id: "2" }, { section: "b" }, { id: "1" }, {}];
  assert.deepEqual(places(table, false), [
    { row: 1, folders: [""] },
    { row: 2, folders: [""] },
    { row: 5, folders: [""] },
  ]);
  assert.deepEqual(places(table, true), [
    { row: 1, folders: ["a", "b"] },
    { row: 2, folders: ["a"] },
    { row: 5, folders: ["b"] },
  ]);
});
