// The records of "Ze-Notes AI" stay left out when their collection is in the trash or erased, and only they do.
//   node --test "src/Core/AiLibrary/test/*.test.mjs"
// Zotero is stood in for, as its version 10 does; it is tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `export { default as AiLibrary } from "./index";
      export { default as AiWriter } from "./write";
      export { recordOf } from "../Corrections/record";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  external: ["crypto"],
});
const { AiLibrary, AiWriter, recordOf } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const MINE = 1;
const GROUP = 4;
const NAME = "Ze-Notes AI";
let prefs;
let collections;
let scans;

class Collection {
  constructor({ name, libraryID, parentID = false }) {
    Object.assign(this, { name, libraryID, parentID, deleted: false });
  }
  saveTx = async () => {
    this.id = collections.length + 1;
    this.key = `COLLEC${String(this.id).padStart(2, "0")}`;
    collections.push(this);
  };
}

class Item {
  constructor(itemType) {
    Object.assign(this, { itemType, libraryID: MINE, fields: {}, collections: [] });
  }
  setField = (field, value) => void (this.fields[field] = value);
  getField = (field) => this.fields[field] ?? "";
  setCreators() {}
  addTag() {}
  setCollections = (ids) => void (this.collections = ids);
  // Those in the trash only when asked for
  getCollections = (includeTrashed) =>
    this.collections.filter((id) => {
      const collection = Zotero.Collections.get(id);
      if (!collection) throw new Error(`Collection ${id} not found`);
      return includeTrashed || !collection.deleted;
    });
  save = async () => void items.push(this);
}

globalThis.Zotero = {
  Collection,
  Item,
  Prefs: {
    get: (key) => prefs[key.replace("extensions.zenotes.v1.", "")],
    set: (key, value) => void (prefs[key.replace("extensions.zenotes.v1.", "")] = value),
  },
  Libraries: { userLibraryID: MINE },
  Collections: {
    get: (id) => collections.find((c) => c.id === id) ?? false,
    // One in the trash is given by its key, but not in the list unless asked for
    getByLibraryAndKey: (libraryID, key) =>
      collections.find((c) => c.libraryID === libraryID && c.key === key) ?? false,
    getByLibrary: (libraryID, recursive, includeTrashed) => {
      scans += 1;
      return collections.filter(
        (c) => c.libraryID === libraryID && (recursive || !c.parentID) && (includeTrashed || !c.deleted),
      );
    },
  },
};

const inside = (collection) => [
  collection,
  ...collections.filter((c) => c.parentID === collection.id).flatMap((c) => inside(c)),
];
/** As Zotero does: what is inside goes to the trash too, and the items stay in their collections. */
const trash = (collection) => inside(collection).forEach((c) => (c.deleted = true));
let items;
function erase(collection) {
  const gone = inside(collection);
  collections = collections.filter((c) => !gone.includes(c));
  for (const item of items) item.collections = item.collections.filter((id) => !gone.some((c) => c.id === id));
}

async function folder(name, parent, libraryID = MINE) {
  const collection = new Collection({ name, libraryID, parentID: parent?.id });
  await collection.saveTx();
  return collection;
}
function item(type, fields, ...places) {
  const made = new Item(type);
  Object.assign(made, { fields, collections: places.map((c) => c.id) });
  items.push(made);
  return made;
}
const LINK = "zotero://select/library/items/ABCD2345";
/** A record as accepting a correction makes it. */
async function record(collection) {
  const proposal = { id: "P1", date: "2026-12-26T10:00:00.000Z", ai: "Claude Code", changes: [] };
  const about = { title: "Teachers and elders", credit: "Rakoto (2021)", link: LINK };
  const kept = recordOf(about, proposal, [], new Date(), (field) => field);
  await AiWriter.add(collection, kept);
  return items.at(-1);
}
const areRecords = (...list) => list.map((i) => AiLibrary.isRecord(i));

beforeEach(() => {
  prefs = {};
  collections = [];
  items = [];
  scans = 0;
});

test("a record stays left out with its collection in the trash, then erased", async () => {
  const own = await AiWriter.ready();
  const kept = await record(own);
  assert.deepEqual(areRecords(kept), [true]);
  trash(own);
  assert.deepEqual(kept.getCollections(), []);
  assert.deepEqual(areRecords(kept), [true]);
  assert.equal(AiLibrary.holds(own), true);
  erase(own);
  assert.deepEqual(kept.getCollections(true), []);
  assert.deepEqual(areRecords(kept), [true]);
});

test("also when only a collection inside it, or the one above it, is in the trash", async () => {
  const own = await AiWriter.ready();
  const year = await folder("2026", own);
  const kept = await record(year);
  kept.setField("title", "Retitled");
  trash(year);
  assert.equal(AiLibrary.collection(), own);
  assert.deepEqual(areRecords(kept), [true]);
  const above = await folder("Archives");
  own.parentID = above.id;
  trash(above);
  assert.deepEqual(areRecords(kept), [true]);
});

test("a new collection is made next to one in the trash, and the records of both are left out", async () => {
  const old = await AiWriter.ready();
  const first = await record(old);
  trash(old);
  assert.equal(AiLibrary.collection(), null);
  const fresh = await AiWriter.ready();
  assert.notEqual(fresh, old);
  assert.deepEqual([fresh.name, fresh.deleted, old.deleted, collections.length], [NAME, false, true, 2]);
  assert.equal(AiLibrary.collection(), fresh);
  const second = await record(fresh);
  assert.deepEqual(areRecords(first, second), [true, true]);
  // The old one put back
  old.deleted = false;
  assert.deepEqual(areRecords(first, second), [true, true]);
  assert.deepEqual(
    [old, fresh].map((c) => AiLibrary.holds(c)),
    [true, true],
  );
  assert.equal(await AiWriter.ready(), fresh);
});

test("the old one renamed, then in the trash with a new one made: its records are known by themselves", async () => {
  const old = await AiWriter.ready();
  old.name = "Renamed";
  const kept = await record(old);
  trash(old);
  assert.deepEqual(areRecords(kept), [true]);
  await AiWriter.ready();
  assert.equal(AiLibrary.holds(old), false);
  assert.deepEqual(areRecords(kept), [true]);
});

test("what may be the person's own is shown: in the trashed collection, in none, or in one of theirs", async () => {
  const own = await AiWriter.ready();
  const thesis = await folder("Thesis");
  const book = item("book", { title: "A book", url: LINK }, own);
  const message = item("instantMessage", { title: "Hery, on the interviews", url: "https://example.org" }, own);
  const bare = item("instantMessage", { title: "AI correction · to do" }, own);
  const linked = item("instantMessage", { title: "To read again", url: LINK });
  const moved = await record(own);
  moved.setCollections([thesis.id]);
  const both = await record(own);
  both.setCollections([own.id, thesis.id]);
  assert.deepEqual(areRecords(linked, moved, both), [false, false, false]);
  trash(own);
  assert.deepEqual(areRecords(book, message, bare, linked, moved, both), Array(6).fill(false));
  erase(own);
  assert.deepEqual(areRecords(book, message, bare, linked, moved, both), Array(6).fill(false));
  assert.equal(AiLibrary.holds(thesis), false);
});

test("a collection of that name in a group, or inside one of the person's, is not this one", async () => {
  const thesis = await folder("Thesis");
  const deep = await folder(NAME, thesis);
  const shared = await folder(NAME, undefined, GROUP);
  assert.deepEqual(
    [deep, shared].map((c) => AiLibrary.holds(c)),
    [false, false],
  );
  const copy = await record(shared);
  copy.libraryID = GROUP;
  trash(shared);
  assert.deepEqual(areRecords(copy), [false]);
});

test("asked for each item of a library, it does not go through the collections", async () => {
  const own = await folder(NAME);
  const kept = await record(own);
  areRecords(kept);
  trash(own);
  areRecords(kept, item("book", { title: "A book" }));
  assert.equal(scans, 0);
});
