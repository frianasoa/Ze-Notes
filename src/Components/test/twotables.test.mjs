// Two tables open: each has its own menus, and listens to its own window, whichever was opened last.
//   node --test "src/Components/test/*.test.mjs"
// The real components, drawn by React on pages made for the tests. The same is tried in Zotero by the job `two-menus`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../Core/Ocr/test/page.mjs";

const SHORTCUT = fileURLToPath(new URL("../../Core/Shortcut.ts", import.meta.url));

const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
/** React draws when it can, later on a busy computer. Then a moment more, for what should not come. */
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
  await pause();
}
/** As each table does: the engine's own page is that of the last one drawn. */
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

const saved = [];
let stored = {};
globalThis.stand = {
  prefs: {
    get: async (key, otherwise) => stored[key] ?? otherwise,
    set: async (key, value) => void saved.push([key, value]),
  },
};
globalThis.Zotero = { logError: (e) => assert.fail(e) };
globalThis.DOMParser = class {
  parseFromString = () => ({ querySelectorAll: () => [], querySelector: () => null });
};

const stubs = {
  css: "export default {};",
  prefs: "export default stand.prefs;",
  utils: "export default { removeHiddenText: (e) => e, splithtmlcomment: () => ({ Part: 'x' }) };",
  imagemenu: "export default { show: (event, context, item) => stand.asked.push(item.noteid) };",
  webpictures: "export default { onclick: () => false };",
  // Whatever is asked of it has a name of its own
  links: "export const followlink = () => {}; export default { carry: (e) => e, restore() {} };",
  other: "export default new Proxy({}, { get: (_, name) => (name === 'get' ? (_, or) => or : name) });",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React, { useRef } from "react";
      import { createRoot } from "react-dom/client";
      import DataContext from "./DataContext";
      import Menu from "./ContextMenu/Menu";
      import NoteElement from "./NoteElement";
      import Shortcuts from "./Shortcuts";
      import { useScrollPersistence } from "./TableHooks";
      export { default as MenuItems } from "./MenuItems";
      const draw = (win, container, children) => {
        const root = createRoot(container);
        root.render(<DataContext.Provider value={{ win }}>{children}</DataContext.Provider>);
        return root;
      };
      export const drawMenu = (win, items) =>
        draw(win, win.root, <Menu items={items} handleClick={() => {}} targetSelector="th" />);
      export const drawShortcuts = (win) => draw(win, win.root, <Shortcuts />);
      export const drawNotes = (win, ids) =>
        draw(win, win.root, ids.map((noteid) => <NoteElement key={noteid} item={{ noteid, text: "" }} />));
      const Scrolled = ({ table }) => (useScrollPersistence("7", useRef(table)), null);
      export const drawScrolled = (win, table) => draw(win, win.root, <Scrolled table={table} />);`,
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
        b.onResolve({ filter: /\/Core\/Shortcut$/ }, () => ({ path: SHORTCUT }));
        const stub = (filter, path) => b.onResolve({ filter }, () => ({ path, namespace: "stub" }));
        stub(/\.module\.css$/, "css");
        stub(/\/NoteImageMenu$/, "imagemenu");
        stub(/\/Core\/Prefs$/, "prefs");
        stub(/\/Core\/Utils$/, "utils");
        stub(/\/Core\/WebPictures$/, "webpictures");
        stub(/\/Core\/ZoteroLinks$|\/Chat\/show$/, "links");
        stub(/\/Core\/|\/NoteTextMenu$/, "other");
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { MenuItems, drawMenu, drawNotes, drawScrolled, drawShortcuts } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

let first;
let second;
beforeEach(() => {
  saved.length = 0;
  stored = {};
  stand.asked = [];
  first = newPage();
  second = newPage();
  // Both loading: the second is the last one before what the first draws has run
  last(second);
});

test("each table has its own menus", () => {
  const [a, b] = [MenuItems.create(), MenuItems.create()];
  const fresh = JSON.stringify(MenuItems.create());
  a.init(
    ["Method"],
    [{ itemid: "1", source: "Rakoto (2021)" }],
    () => {},
    "1",
    (column) => column,
  );
  b.init(
    ["Findings"],
    [],
    () => {},
    "2",
    (column) => column,
  );
  assert.deepEqual(Object.keys(a.header.showcolumns.submenu), ["Method"]);
  assert.deepEqual(Object.keys(b.header.showcolumns.submenu), ["Findings"]);
  assert.deepEqual(Object.keys(b.header.showrows.submenu), []);

  // What a right-click does, then what closing the menu of the other does
  const callback = () => {};
  a.main.claude.submenu.claudecell.label = "Prompt on cell";
  a.main.editannotationcomment = { label: "Edit annotation comment", data: { callback } };
  a.resetkeys.push("mine");
  b.resetmain();
  assert.equal(a.main.editannotationcomment.label, "Edit annotation comment");
  assert.equal(a.main.claude.submenu.claudecell.label, "Prompt on cell");
  assert.ok(!b.resetkeys.includes("mine"));
  a.resetmain();
  assert.equal(a.main.editannotationcomment.label, "");
  assert.equal(JSON.stringify(MenuItems.create()), fresh);
  // The same actions and icons
  assert.equal(a.main.hiderow.onClick, "hiderow");
  assert.equal(typeof a.main.hiderow.icon, "function");
  assert.equal(a.main.hiderow.icon, b.main.hiderow.icon);
});

test("a right-click opens the menu of its own table", async () => {
  const pages = [first, second];
  pages.forEach((page, i) => drawMenu(page, { entry: { label: `Table ${i}` } }));
  // Listening is the last thing done
  const listens = (heard, type) => heard.some(([one]) => one === type);
  await until(() =>
    pages.every((page) => listens(page.heard, "click") && listens(page.document.listeners, "contextmenu")),
  );
  const shown = () => pages.map((page) => page.root.all("li").map((li) => li.textContent.trim()));
  const is = (...wanted) => until(() => JSON.stringify(shown()) === JSON.stringify(wanted));
  const rightclick = (page) => {
    const target = page.document.createElement("th");
    Object.assign(target, { dataset: {}, closest: () => target });
    page.hears("contextmenu", { target, button: 2, clientX: 0, clientY: 0, preventDefault() {} });
  };
  rightclick(first);
  await is(["Table 0"], []);
  assert.deepEqual(shown(), [["Table 0"], []]);
  // A click in the second leaves it, a click in its own window closes it
  const click = (page) => {
    for (const [type, act] of page.heard) if (type === "click") act({ button: 0, target: page.document.body });
    return pause();
  };
  await click(second);
  assert.deepEqual(shown(), [["Table 0"], []]);
  await click(first);
  await is([], []);
  assert.deepEqual(shown(), [[], []]);
});

test("the zoom is that of the table it is made on", async () => {
  const tables = [first, second].map((page) => {
    const table = { style: {} };
    Object.assign(page.document, { querySelector: () => table, querySelectorAll: () => [] });
    drawShortcuts(page);
    return table;
  });
  const zooms = () => tables.map(({ style }) => style.fontSize);
  await until(() => zooms().every(Boolean));
  assert.deepEqual(zooms(), ["1em", "1em"]);
  for (const [type, act] of first.heard) if (type === "wheel") act({ ctrlKey: true, deltaY: -1, preventDefault() {} });
  assert.deepEqual(zooms(), ["1.1em", "1em"]);
  for (const [type, act] of second.heard) if (type === "keydown") act({ ctrlKey: true, key: "-", preventDefault() {} });
  assert.deepEqual(zooms(), ["1.1em", "0.9em"]);
});

test("the menu of an image is for the note it is in", async () => {
  const { prototype } = first.root.constructor;
  prototype.querySelectorAll = function (selector) {
    if (selector === "img") return [(this.image ??= this.ownerDocument.createElement("img"))];
    return this.all("div").filter((div) => `.${div.attributes.class ?? ""}`.startsWith(selector));
  };
  for (const page of [first, second]) {
    page.document.querySelectorAll = (selector) => page.root.querySelectorAll(selector);
    page.MutationObserver = class {
      observe() {}
      disconnect() {}
    };
  }
  try {
    drawNotes(first, [1, 2]);
    const listening = () =>
      first.root.querySelectorAll(".note-container")[0]?.querySelectorAll("img")[0].listeners.length;
    await until(listening);
    const [image] = first.root.querySelectorAll(".note-container")[0].querySelectorAll("img");
    for (const [type, act] of image.listeners) if (type === "contextmenu") act({});
    assert.deepEqual([...new Set(stand.asked)], [1]);
  } finally {
    delete prototype.querySelectorAll;
  }
});

/** A table in a page that scrolls. */
async function scrolled(page) {
  const main = page.document.createElement("main");
  Object.assign(main, { places: [], scrollTo: (x, y) => main.places.push([x, y]) });
  const root = drawScrolled(page, { closest: () => main });
  await until(() => main.listeners.length && (main.places.length || !stored["scroll-x/7"]));
  const scroll = (left, top) => {
    Object.assign(main, { scrollLeft: left, scrollTop: top });
    for (const [type, act] of main.listeners) if (type === "scroll") act({});
  };
  return { main, root, scroll };
}

test("where a table is scrolled to is stored once the scrolling pauses", async () => {
  stored = { "scroll-x/7": "10", "scroll-y/7": "20" };
  const { main, scroll } = await scrolled(first);
  assert.deepEqual(main.places, [[10, 20]]);
  for (let i = 1; i <= 50; i++) scroll(i, i * 2);
  assert.deepEqual(saved, []);
  await pause(400);
  assert.deepEqual(saved, [
    ["scroll-x/7", "50"],
    ["scroll-y/7", "100"],
  ]);
});

test("it is stored at once when the page is left, or the table taken away, and no more after", async () => {
  const one = await scrolled(first);
  one.scroll(1, 2);
  first.leave();
  assert.deepEqual(saved, [
    ["scroll-x/7", "1"],
    ["scroll-y/7", "2"],
  ]);

  saved.length = 0;
  const other = await scrolled(second);
  other.scroll(3, 4);
  other.root.unmount();
  await pause();
  assert.deepEqual(saved, [
    ["scroll-x/7", "3"],
    ["scroll-y/7", "4"],
  ]);
  assert.deepEqual(other.main.listeners, []);
  await pause(400);
  assert.equal(saved.length, 2);
});
