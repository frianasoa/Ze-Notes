// The bar beside the page's title does what the titles' menu does, for its own table.
//   node --test "src/Components/test/tablebar.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../Core/Ocr/test/page.mjs";

const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
  await pause();
}
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

let done;
globalThis.stand = new Proxy({}, { get: (_, name) => (item, data) => void done.push([name, item, data]) });
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import TableBar from "./TableBar";
      export const draw = (win, props) => createRoot(win.root).render(<TableBar win={win} {...props} />);`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /Core\/Actions$/ }, () => ({ path: "actions", namespace: "stub" }));
        b.onResolve({ filter: /\.css$/ }, () => ({ path: "css", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: path === "css" ? "export default {};" : "export default stand;",
        }));
      },
    },
  ],
});
const { draw } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

async function bar(collectionid, more = {}) {
  const page = newPage();
  last(page);
  const place = page.document.body.appendChild(page.document.createElement("span"));
  page.document.getElementById = (id) => (id === "table-bar" ? place : null);
  const entry = (name) => ({ label: name, onClick: (item, data) => void done.push([name, item, data]) });
  const entries = () => ({ columnsort: entry("columns"), tablesort: entry("sort"), exportas: entry("export") });
  draw(page, { collectionid, filter: "withtags", isempty: false, entries, ...more });
  await until(() => place.all("button").length);
  const button = (label) => place.all("button").find((e) => e.textContent === label);
  return {
    page,
    place,
    button,
    press: async (label) => {
      const event = { type: "click", target: button(label), bubbles: true, button: 0, timeStamp: Date.now() };
      Object.assign(event, { preventDefault() {}, stopPropagation() {} });
      // React listens to the place of a portal as well
      for (const [type, act] of place.listeners) if (type === "click") act(event);
      await pause();
    },
  };
}

beforeEach(() => (done = []));

test("the words, in order, each doing what the menu does, for its table", async () => {
  const one = await bar("7");
  const two = await bar("8");
  const words = one.place.all("button").map((e) => e.textContent);
  assert.deepEqual(words, ["Columns", "Filter", "Sort", "Export", "Reload", "Settings"]);
  for (const word of ["Columns", "Sort", "Export", "Settings"]) await one.press(word);
  await two.press("Columns");
  const acts = done.map(([name, , data]) => `${name} ${data.collectionid}`);
  assert.deepEqual(acts, ["columns 7", "sort 7", "export 7", "opensettings 7", "columns 8"]);
});

test("the filter in use is ticked, and another one is chosen in the list", async () => {
  const { press, place, button } = await bar("7");
  await press("Filter");
  const ticked = place.all("button").filter((e) => String(e.attributes["aria-checked"]) === "true");
  assert.deepEqual(
    ticked.map((e) => e.textContent),
    ["With notes or highlights"],
  );
  await press("With notes or highlights");
  assert.deepEqual([done, button("Show all")], [[], undefined]);
  await press("Filter");
  await press("Show all");
  const acts = done.map(([name, item, data]) => [name, item.data.filter, data.collectionid]);
  assert.deepEqual(acts, [["filterdata", "all", "7"]]);
});

test("the list closes with Esc, or a click elsewhere", async () => {
  const { press, page, button } = await bar("7");
  for (const leave of [() => page.presses("Escape"), () => page.hears("mousedown", { target: page.root })]) {
    await press("Filter");
    assert.ok(button("Show all"));
    button("Filter").parentNode.querySelector = () => null;
    leave();
    await pause();
    assert.equal(button("Show all"), undefined);
  }
});

test("Reload loads its own page again, and stands out once something changed in Zotero", async () => {
  const one = await bar("7", { ischanged: false });
  const two = await bar("8", { ischanged: true });
  const loaded = [];
  for (const [name, { page }] of Object.entries({ one, two })) page.location = { reload: () => loaded.push(name) };
  assert.deepEqual(
    [one, two].map(({ button }) => String(button("Reload").attributes["data-changed"])),
    ["false", "true"],
  );
  await two.press("Reload");
  assert.deepEqual(loaded, ["two"]);
});

test("without papers, nothing to arrange or export, and the settings still open", async () => {
  const { place } = await bar("7", { isempty: true });
  const off = place.all("button").filter((e) => e.disabled);
  assert.deepEqual(
    off.map((e) => e.textContent),
    ["Columns", "Sort", "Export"],
  );
});
