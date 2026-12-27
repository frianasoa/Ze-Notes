// "Show columns" and "Show rows" are in the menu of the titles only when there is something to show.
//   node --test src/Components/MenuItems/test/headermenu.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const SHORTCUT = fileURLToPath(new URL("../../../Core/Shortcut.ts", import.meta.url));

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../index.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/Core\/Shortcut$/ }, () => ({ path: SHORTCUT }));
        b.onResolve({ filter: /^react|\/Core\// }, () => ({ path: "other", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "module.exports = new Proxy({}, { get: () => undefined });",
        }));
      },
    },
  ],
});
const { default: MenuItems } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
/** The menu leaves out what has no label. */
const shown = ({ header }) => ["showcolumns", "showrows"].filter((key) => header[key].label);

test("each is there when it has something, and back when something is hidden later", () => {
  const menus = MenuItems.create();
  const row = { itemid: "1", source: "Rakoto (2021)" };
  const init = (columns, rows) => {
    menus.init(
      columns,
      rows,
      () => {},
      "7",
      (column) => (column === "bookTitle" ? "Book title" : column),
    );
    return shown(menus);
  };
  assert.deepEqual(init([], []), []);
  assert.deepEqual(init(["Method"], []), ["showcolumns"]);
  assert.deepEqual(init([], [row]), ["showrows"]);
  assert.deepEqual(init(["Method"], [row]), ["showcolumns", "showrows"]);
  assert.equal(menus.header.showcolumns.label, "Show columns");
  assert.equal(menus.header.showrows.label, "Show rows");
  assert.deepEqual(init([], []), []);
});

test("a hidden column is listed by its readable name, and shown by its own", () => {
  const menus = MenuItems.create();
  menus.init(
    ["bookTitle", "Method"],
    [],
    () => {},
    "7",
    (column) => (column === "bookTitle" ? "Book title" : column),
  );
  const entries = Object.values(menus.header.showcolumns.submenu);
  assert.deepEqual(
    entries.map(({ label, data }) => [label, data.column]),
    [
      ["Book title", "bookTitle"],
      ["Method", "Method"],
    ],
  );
});
