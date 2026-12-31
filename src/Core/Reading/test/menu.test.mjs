// Tools › Ze Notes › Reading pass…, on the tab in front: a PDF's own window, even while the PDF is still loading.
//   node --test "src/Core/Reading/test/*.test.mjs"
// The menu, the controller and the reading of the pages are the real ones; Zotero, its reader, the AI and the window
// are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  ZPrefs: `const settings = { "claude-api-key": "invented" };
    export default { get: (k, d = "") => settings[k] ?? d, getb: async (k) => settings[k] ?? "", set() {} };`,
  Database: "export default { DB: { queryAsync: async () => [] } };",
  Request: "export default { send: async () => { globalThis.__asked += 1; return '[]'; } };",
  Annotate: "export const createAnnotations = 0, deleteAnnotation = 0, editAnnotation = 0;",
  MainMenu: "export default { getmenupopup: () => ({ appendChild() {} }) };",
  globals: `export const createXULElement = () => ({
    setAttribute() {},
    addEventListener: (_, listener) => (globalThis.__click = listener),
  });`,
  host: "export const showTab = (tab) => void globalThis.__tabs.push(tab); export const closeHost = () => {};",
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../index.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const filter = /\/(ZPrefs|Database|Request|AiNotes|Annotate|MainMenu|globals|host)$/;
        b.onResolve({ filter }, ({ path }) => ({ path: path.split("/").at(-1), namespace: "stub" }));
        b.onResolve({ filter: /^crypto$/ }, () => ({ path: "crypto", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path] ?? "module.exports = {};",
        }));
      },
    },
  ],
});
const { default: Reading } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** What should come comes later on a busy computer. Then a moment more, for what should not come. */
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await wait(2);
  await wait(20);
}
let tabs;
let readers;
let alerts;
/** Pauses of the plugin last this long at most. */
let pause;

/** A reader as it is before its document has loaded; `load` ends the loading of a PDF of one page. */
function readerOf(pdf, tabID = "tab1") {
  const item = { id: 7, key: "PDF1", libraryID: 1, isPDFAttachment: () => pdf, getField: () => "Paper" };
  let init;
  const reader = { _item: item, itemID: 7, tabID, _initPromise: new Promise((resolve) => (init = resolve)) };
  reader.load = () => {
    const page = { getTextContent: async () => ({ items: [{ str: "Some words." }] }), view: [0, 0, 1, 1] };
    const PDFViewerApplication = { pdfDocument: { numPages: 1, getPage: async () => page } };
    reader._internalReader = { _primaryView: { _iframeWindow: { PDFViewerApplication } } };
    init();
  };
  return reader;
}

beforeEach(() => {
  [readers, alerts, pause] = [[], [], 5];
  globalThis.__tabs = tabs = [];
  globalThis.__asked = 0;
  const paper = { id: 1, key: "ITEM1", libraryID: 1, isRegularItem: () => true, getField: () => "" };
  const win = {
    document: { getElementById: () => null },
    Zotero_Tabs: { selectedType: "reader", selectedID: "tab1" },
    ZoteroPane: { getSelectedItems: () => [paper] },
    alert: (text) => alerts.push(text),
  };
  globalThis.Zotero = {
    log() {},
    getMainWindows: () => [win],
    getMainWindow: () => win,
    Promise: { delay: (ms) => wait(Math.min(ms, pause)) },
    Reader: {
      _readers: readers,
      registerEventListener() {},
      getByTabID: (id) => readers.find((r) => r.tabID === id),
    },
    Items: { getByLibraryAndKey: () => false, get: () => ({}) },
    Relations: {},
    Translate: { SandboxManager: class {} },
  };
  Reading.init();
});

test("a PDF still loading gets its own window, and Read waits for it", async () => {
  readers.push(readerOf(true));
  globalThis.__click();
  await until(() => tabs.length);
  assert.deepEqual([tabs.map((t) => [t.kind, t.id]), alerts], [[["pdf", "pdf:1/PDF1"]], []]);

  const { controller } = tabs[0];
  await controller.providers();
  const said = [];
  const read = controller.run({ ...controller.defaults, provider: "claude" }, (message) => said.push(message));
  await wait(20);
  assert.deepEqual([said, globalThis.__asked], [["Opening the PDF…"], 0]);
  readers[0].load();
  assert.deepEqual((await read).problems, []);
  assert.equal(globalThis.__asked, 1);
});

test("a PDF that never loads: Read says so in the end", async () => {
  readers.push(readerOf(true));
  globalThis.__click();
  await until(() => tabs.length);
  const { controller } = tabs[0];
  await controller.providers();
  const { now } = Date;
  let hours = 0;
  Date.now = () => now() + 3600000 * hours++;
  globalThis.Zotero.getMainWindow().Zotero_Tabs.select = () => {};
  try {
    await assert.rejects(
      controller.run({ ...controller.defaults, provider: "claude" }, () => {}),
      {
        message: "The PDF did not finish loading.",
      },
    );
  } finally {
    Date.now = now;
  }
});

test("a tab kept from the last session: its reader comes later; clicked twice, both are for the same window", async () => {
  globalThis.Zotero.getMainWindow().Zotero_Tabs.selectedType = "reader-loading";
  globalThis.__click();
  globalThis.__click();
  await wait(20);
  assert.equal(tabs.length, 0);
  readers.push(readerOf(true));
  await until(() => tabs.length > 1);
  assert.deepEqual([[...new Set(tabs.map((t) => t.id))], alerts], [["pdf:1/PDF1"], []]);
});

test("a tab whose reader never comes: it is said, and no other window opens", async () => {
  const { now } = Date;
  let seconds = 0;
  Date.now = () => now() + 1000 * seconds++;
  try {
    globalThis.__click();
    for (let i = 0; i < 1000 && !alerts.length; i++) await wait(5);
    await wait(20);
  } finally {
    Date.now = now;
  }
  assert.deepEqual([tabs, alerts], [[], ["This tab is still opening. Choose Reading pass again in a moment."]]);
});

test("an EPUB or a snapshot in front: the library's selection, as before", async () => {
  readers.push(readerOf(false));
  globalThis.__click();
  await until(() => tabs.length);
  assert.deepEqual([tabs.map((t) => t.kind), alerts], [["batch"], []]);
});
