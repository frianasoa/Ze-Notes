// The papers of a whole library: those in no collection too, once each, without what is left out on purpose.
//   node --test src/Core/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "./Format": `export default { date: () => "", source: () => "", zpaths: () => [],
    tagged: async (item) => (globalThis.read.push(item.id), {}) };`,
  "./Utils": `export default { toxhtml: (text) => text };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Data.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  external: ["crypto"],
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: Data } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const MINE = 1;
const GROUP = 4;
let prefs;
let items;
let folders;

function add(id, ...collections) {
  const item = { id, libraryID: MINE, collections, deleted: false, parentKey: false };
  item.getID = () => id;
  item.getField = () => "";
  item.getCollections = () => item.collections;
  item.isTopLevelItem = () => !item.parentKey;
  items.set(id, item);
  return item;
}

function folder(id, name, parentID = false, libraryID = MINE) {
  const inside = () => [...folders.values()].filter((c) => c.parentID === id);
  folders.set(id, {
    id,
    name,
    parentID,
    libraryID,
    getChildItems: () => [...items.values()].filter((i) => !i.deleted && i.collections.includes(id)),
    getChildCollections: (ids) => (ids ? inside().map((c) => c.id) : inside()),
  });
}

const under = (parentID, libraryID, deep) =>
  [...folders.values()]
    .filter((c) => c.libraryID === libraryID && c.parentID === parentID)
    .flatMap((c) => [c, ...(deep ? under(c.id, libraryID, true) : [])]);

globalThis.Zotero = {
  Prefs: { get: (key) => prefs[key.replace("extensions.zenotes.v1.", "")] },
  Libraries: { userLibraryID: MINE, get: () => ({ waitForDataLoad: async () => {} }) },
  Collections: {
    get: (id) => folders.get(id) ?? false,
    getByLibrary: (libraryID, deep) => under(false, libraryID, deep),
  },
  Groups: { getLibraryIDFromGroupID: (id) => (id === 55 ? GROUP : false) },
  Items: {
    // As Zotero 10 does: highlights come with "top-level" items, and in no order one can count on
    getAll: async (libraryID, topLevel, includeDeleted, asIDs) => {
      assert.deepEqual([topLevel, includeDeleted, asIDs], [true, false, true]);
      return [...items.values()]
        .filter((i) => i.libraryID === libraryID && !i.deleted)
        .map((i) => i.id)
        .reverse();
    },
    getAsync: async (ids) => ids.map((id) => items.get(id)),
  },
  ItemTypes: { getName: () => "book" },
};

beforeEach(() => {
  globalThis.read = [];
  prefs = {};
  items = new Map();
  folders = new Map();
  folder(1, "Thesis");
  folder(2, "Chapter", 1);
  folder(3, "Part", 2);
  folder(4, "Other");
  folder(5, "Ze-Notes AI");
  folder(6, "Inside", 5);
  add(10, 1, 2);
  add(11, 1, 4);
  add(12, 2);
  add(13, 3);
});

const library = { collection: {}, group: {}, library: { id: MINE, name: "My Library" } };
const ids = async (info) => (await Data.items(info)).map((row) => row.id[0].text);

test("a paper in no collection is there, after the others", async () => {
  add(31);
  add(30);
  assert.deepEqual(await ids(library), [10, 11, 12, 13, 30, 31]);
});

test("a library without any collection is not empty", async () => {
  folders.clear();
  items.clear();
  add(30);
  assert.deepEqual(await ids(library), [30]);
});

test("a group's library too, and only its own papers", async () => {
  folder(7, "Shared", false, GROUP);
  add(40, 7).libraryID = GROUP;
  add(41).libraryID = GROUP;
  assert.deepEqual(await ids({ collection: {}, group: { id: 55 }, library: { id: GROUP, name: "" } }), [40, 41]);
});

test("each paper is read once, whatever the number of collections and levels", async () => {
  assert.deepEqual(await ids(library), [10, 11, 12, 13]);
  assert.deepEqual(globalThis.read, [10, 11, 12, 13]);
});

test("the trash, highlights, and what is only in Ze-Notes AI stay out", async () => {
  add(30).deleted = true;
  add(12, 2).deleted = true;
  add(33).parentKey = "ABCD2345";
  add(34, 5);
  add(35, 6);
  add(36, 5, 4);
  assert.deepEqual(await ids(library), [10, 11, 13, 36]);
});

test("with duplicate rows allowed, the repeats are those there were, each paper being read once", async () => {
  prefs["allow-duplicate-rows"] = true;
  add(30);
  add(34, 5);
  assert.deepEqual(await ids(library), [10, 11, 10, 12, 13, 10, 12, 13, 13, 11, 30]);
  assert.deepEqual(globalThis.read, [10, 11, 12, 13, 30]);
});

test("a collection gives what it did: its papers, then those of each level, and nothing else", async () => {
  add(30);
  assert.deepEqual(await ids({ collection: { id: 1 } }), [10, 11, 10, 12, 13]);
  assert.deepEqual(await ids({ collection: { id: 2 } }), [10, 12, 13]);
});
