// "Find in page", in the menu of the column titles, opens the find bar of its own table, which searches its own page.
//   node --test "src/Components/test/*.test.mjs"
// The real menu, its entry, its action and the find bar, drawn by React on pages made for the tests; the rest of what
// the menu calls is stood in for. The same is tried in Zotero by the trial job `find`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../Core/Ocr/test/page.mjs";

const LABEL = "Find in page [CTRL+F]";
const pause = (ms = 100) => new Promise((r) => setTimeout(r, ms));
/** As each table does: the engine's own page is that of the last one drawn. */
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

const stubs = {
  css: "export default {};",
  actions: `export { default } from "./Dialogs";`,
  // What is only imported
  other: "export default { data: {}, get: (_, or) => or };",
};
const actions = fileURLToPath(new URL("../../Core/Actions", import.meta.url));
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import Menu from "./ContextMenu/Menu";
      import HeaderMenu from "./MenuItems/HeaderMenu";
      export { default as FindBar } from "./FindBar";
      export const drawMenu = (container) =>
        createRoot(container).render(<Menu items={HeaderMenu.data} handleClick={() => {}} targetSelector="th" />);`,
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
        const stub = (filter, path) => b.onResolve({ filter }, () => ({ path, namespace: "stub" }));
        stub(/\.module\.css$/, "css");
        stub(/\/Core\/Actions$/, "actions");
        stub(/\/Icons$|\/(Config|Exporter|TablePrefs|ZPrefs|Prefs)$|\/Components\/Dialog\//, "other");
        stub(/^\.\/(TableSettings|DataSettings|Visibility|Reload)$/, "other");
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path], resolveDir: actions }));
      },
    },
  ],
});
const { FindBar, drawMenu } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** A table as this test needs it: a page with one column title, its menu and its find bar. */
class Table {
  page = newPage();
  searches = [];

  async open() {
    const { page } = this;
    const { document } = page;
    page.find = (...search) => (this.searches.push(search), true);
    this.menu = page.root;
    this.bar = document.body.appendChild(document.createElement("div"));
    this.title = document.body.appendChild(document.createElement("th"));
    // The same in every table, as when one is open in two tabs
    Object.assign(this.title, { dataset: { collectionid: "1" }, closest: () => this.title });
    last(page);
    FindBar.init(page, this.bar);
    drawMenu(this.menu);
    await pause(60);
    return this;
  }
  async click(root, target) {
    this.page.root = root;
    this.page.does("click", target);
    this.page.hears("click", { target, button: 0 });
    await pause();
  }
  /** Chooses "Find in page" in the menu of the column title. */
  async choose() {
    this.page.hears("contextmenu", { target: this.title, button: 2, clientX: 0, clientY: 0, preventDefault() {} });
    await pause();
    const find = () => this.menu.all("li").find((li) => li.textContent.trim() === LABEL);
    // Drawn later on a computer that has much to do
    for (let i = 0; i < 30 && !find(); i += 1) await pause();
    const entry = find();
    assert.ok(entry, "the menu is open in its own page");
    await this.click(this.menu, entry);
  }
  async type(text) {
    this.page.root = this.bar;
    this.page.types(this.bar.all("input")[0], text);
    await pause();
  }
  get shown() {
    return this.bar.all("input").length === 1;
  }
}

let first;
let second;
const shown = () => [first.shown, second.shown];
beforeEach(async () => {
  first = await new Table().open();
  second = await new Table().open();
});

test("the entry opens the find bar of the table it is chosen in, whichever was opened last", async () => {
  await first.choose();
  assert.deepEqual(shown(), [true, false]);
  first.page.presses("Escape");
  await pause();
  assert.deepEqual(shown(), [false, false]);
  await second.choose();
  assert.deepEqual(shown(), [false, true]);
});

test("a bar already open in the other table stays as it is", async () => {
  await first.choose();
  await second.choose();
  assert.deepEqual(shown(), [true, true]);
  await second.click(second.menu, second.title);
  assert.deepEqual(shown(), [true, false]);
});

test("what is searched, the next and the previous are looked for in the bar's own page", async () => {
  await first.choose();
  await first.type("roof");
  const [input] = first.bar.all("input");
  input.blur = () => {};
  for (const [type, act] of input.listeners) if (type === "keydown") act({ key: "Enter", preventDefault() {} });
  const [next, previous] = first.bar.all("button");
  await first.click(first.bar, next);
  await first.click(first.bar, previous);
  assert.deepEqual(first.searches, [["roof"], ["roof"], ["roof", false, true]]);
  assert.deepEqual(second.searches, []);
  assert.deepEqual(shown(), [true, false]);
});

test("the focus comes back to the button of the bar after each search", async () => {
  await first.choose();
  await first.type("roof");
  const [input] = first.bar.all("input");
  const [next, previous] = first.bar.all("button");
  // As Firefox does at times: another button of the page has the focus after a search
  let focused;
  first.page.find = () => ((focused = "Columns"), true);
  next.focus = () => void (focused = "next");
  previous.focus = () => void (focused = "previous");
  input.blur = () => {};
  for (const [type, act] of input.listeners) if (type === "keydown") act({ key: "Enter", preventDefault() {} });
  assert.equal(focused, "next");
  await first.click(first.bar, next);
  assert.equal(focused, "next");
  await first.click(first.bar, previous);
  assert.equal(focused, "previous");
});

test("Ctrl + F opens the bar everywhere, Cmd + F on a Mac only", async () => {
  const press = async (keys) => {
    first.page.presses("Escape");
    await pause();
    first.page.hears("keydown", { key: "f", ctrlKey: false, metaKey: false, preventDefault() {}, ...keys });
    await pause();
    return first.shown;
  };
  try {
    globalThis.Zotero = { isMac: false };
    assert.deepEqual(
      [await press({ ctrlKey: true }), await press({ metaKey: true }), await press({})],
      [true, false, false],
    );
    globalThis.Zotero = { isMac: true };
    assert.deepEqual(
      [await press({ ctrlKey: true }), await press({ metaKey: true }), await press({})],
      [true, true, false],
    );
  } finally {
    delete globalThis.Zotero;
  }
});
