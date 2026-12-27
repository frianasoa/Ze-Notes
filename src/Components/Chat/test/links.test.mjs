// The links of a note into Zotero, such as the sources of an answer saved as a note: their address stays on the page, and
// a click goes to the highlight or the note in the table, or to Zotero, as the setting says.
//   node --test src/Components/Chat/test/links.test.mjs
// It is tried in Zotero itself by the job `chat-note-links`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `export { followlink } from "./show"; export { default as ZoteroLinks } from "../../Core/ZoteroLinks";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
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
        const stubs = {
          ZPrefs: "export default { get: () => globalThis.stand.setting };",
          choosing: "export const idOfRow = (row) => row.id; export const keyOfRow = (row) => row.key;",
          "react-dom": "export const flushSync = (change) => change();",
        };
        b.onResolve({ filter: /(^|\/)(ZPrefs|choosing|react-dom)$/ }, ({ path }) => ({
          path: path.split("/").pop(),
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const code = Buffer.from(outputFiles[0].text).toString("base64");
const { followlink, ZoteroLinks } = await import(`data:text/javascript;base64,${code}`);

const PDF = "zotero://open-pdf/library/items/PDF1?annotation=MARK1";
const NOTE = "zotero://select/library/items/NOTE1";
const PAPER = "zotero://select/library/items/PAPER1";
const IN_GROUP = "zotero://select/groups/77/items/NOTE9";
/** By library and key. */
const items = {
  "1 MARK1": { id: 11, key: "MARK1", isRegularItem: () => false },
  "1 NOTE1": { id: 12, key: "NOTE1", isRegularItem: () => false },
  "1 PAPER1": { id: 13, key: "PAPER1", isRegularItem: () => true },
  "5 NOTE9": { id: 19, key: "NOTE9", isRegularItem: () => false },
  "1 BIN1": { id: 20, key: "BIN1", deleted: true, isRegularItem: () => false },
};
let shown;
let opened;
let told;
globalThis.stand = {};
globalThis.Zotero = {
  Libraries: { userLibraryID: 1 },
  Groups: { getLibraryIDFromGroupID: (id) => (id === 77 ? 5 : false) },
  Items: { getByLibraryAndKey: (library, key) => items[`${library} ${key}`] ?? false },
  getMainWindow: () => ({
    alert: (words) => void told.push(words),
    ZoteroPane: { loadURI: (url) => void opened.push(url) },
  }),
};
/** A part of the table; `tab` is that of the subcollection it is in. */
const part = (what, tab = "") => ({
  what,
  tab,
  style: {},
  dataset: { itemid: what, column: "Method" },
  querySelector: () => null,
  getBoundingClientRect: () => ({ height: 10 }),
  scrollIntoView: () => void shown.push(what),
});
/** A table with these parts, which shows a tab, or all when it is "". */
function tableOf(parts, tab = "") {
  const table = {
    tab,
    win: {
      innerHeight: 100,
      document: {
        querySelectorAll: (selector) =>
          parts
            .filter(({ what }) => (selector.includes("td.") ? /^\d+$/.test(what) : selector.includes(`[data-${what}]`)))
            .map((one) =>
              Object.assign(one, { getClientRects: () => (!table.tab || one.tab === table.tab ? [one] : []) }),
            ),
      },
    },
    seen: () => ({ rows: [{ id: "13", key: "PAPER1" }], tab: table.tab, selectTab: (next) => (table.tab = next) }),
  };
  return table;
}
const parts = () => [part('annotationid="11"'), part('noteid="12"', "A"), part("13")];

beforeEach(() => {
  [shown, opened, told] = [[], [], []];
  globalThis.stand.setting = "table";
});

test("a click shows the highlight, the note or the paper in the table", () => {
  for (const url of [PDF, NOTE, PAPER]) followlink(tableOf(parts()), url);
  assert.deepEqual(shown, ['annotationid="11"', 'noteid="12"', "13"]);
  assert.deepEqual([opened, told], [[], []]);
});

test("it is looked for in the other tabs too, and the tab stays when it is nowhere", () => {
  const table = tableOf(parts(), "B");
  followlink(table, NOTE);
  assert.deepEqual([shown, table.tab, opened], [['noteid="12"'], "", []]);
  const other = tableOf([], "B");
  followlink(other, NOTE);
  assert.deepEqual([other.tab, opened], ["B", [NOTE]]);
});

test("Zotero opens what the table does not show, and all of them when the setting says so", () => {
  followlink(tableOf(parts()), IN_GROUP);
  followlink(undefined, NOTE);
  followlink(tableOf(parts()), "zotero://select/library/collections/ABCD2345");
  globalThis.stand.setting = "zotero";
  for (const url of [PDF, NOTE, PAPER]) followlink(tableOf(parts()), url);
  assert.deepEqual(opened, [IN_GROUP, NOTE, "zotero://select/library/collections/ABCD2345", PDF, NOTE, PAPER]);
  assert.deepEqual([shown, told], [[], []]);
});

test("what is gone, or in the trash, is told", () => {
  for (const key of ["GONE1", "BIN1"]) followlink(tableOf(parts()), `zotero://select/library/items/${key}`);
  assert.equal(told.length, 2);
  assert.match(told[0], /no longer in Zotero/);
  assert.deepEqual([shown, opened], [[], []]);
});

test("the address of a link is carried through the page, and nothing else is changed", () => {
  const others = '<a href="https://example.org/">web</a> <a class="x">none</a> href="zotero://x"';
  const html = `<p><a title="t" href="${PDF}&amp;x=1">[1]</a> ${others}</p>`;
  const carried = ZoteroLinks.carry(html);
  assert.equal(carried, html.replace(' href="zotero://open', ' data-zotero="zotero://open'));
  const attributes = { "data-zotero": PDF };
  const link = {
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute: (name, value) => void (attributes[name] = value),
    removeAttribute: (name) => void delete attributes[name],
  };
  ZoteroLinks.restore({ querySelectorAll: () => [link] });
  assert.deepEqual(attributes, { href: PDF });
  ZoteroLinks.restore(null);
});
