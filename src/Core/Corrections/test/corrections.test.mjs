// Corrections waiting for the person: nothing written before, all or nothing after, and undone only when untouched.
//   node --test src/Core/Corrections/test/
// Zotero is stood in for; it is tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const FIELDS = ["title", "date", "pages", "url", "abstractNote"];
const MINE = 1;
const GROUP = 5;
let items;
let collections;
let editable;
let failing;
let nextKey;

/** An item whose changes are kept only once saved, as Zotero's are. */
class Item {
  constructor(type) {
    Object.assign(this, { itemType: type, itemTypeID: 1, libraryID: MINE, deleted: false, saves: 0 });
    this.held = { fields: {}, creators: [], tags: [], collections: [] };
    this.saved = structuredClone(this.held);
  }
  getField(f) {
    return this.held.fields[typeof f === "number" ? FIELDS[f - 1] : f] ?? "";
  }
  // Zotero takes out the spaces at the ends.
  setField = (f, v) => void (this.held.fields[f] = v.trim());
  getDisplayTitle = () => this.getField("title");
  getCreatorsJSON = () => structuredClone(this.held.creators);
  setCreators = (list) =>
    void (this.held.creators = list.map((c) =>
      c.fieldMode === 1 ? { creatorType: c.creatorType, name: c.lastName } : { ...c },
    ));
  hasTag = (t) => this.held.tags.includes(t);
  addTag = (t) => void (this.hasTag(t) || this.held.tags.push(t));
  removeTag = (t) => void (this.held.tags = this.held.tags.filter((x) => x !== t));
  getCollections = () => this.held.collections;
  setCollections = (ids) => void (this.held.collections = ids);
  reload = async () => void (this.held = structuredClone(this.saved));
  async save() {
    await new Promise((r) => setTimeout(r, 1));
    for (const tag of this.held.tags) await makeTag(tag, true);
    if (failing === this.itemType) throw new Error("disk full");
    this.key ??= `NEW${nextKey++}`;
    items.set(`${this.libraryID}/${this.key}`, this);
    pending.push(this);
  }
}
let pending = [];

/** As Zotero does: a tag's number is remembered though the save that made it failed. */
let tags;
let remembered;
async function makeTag(tag, used = false) {
  if (used && remembered.has(tag) && !tags.has(tag)) throw new Error("FOREIGN KEY constraint failed");
  remembered.add(tag);
  tags.add(tag);
}

globalThis.Zotero = {
  Item,
  Collection: class {
    constructor({ name, libraryID }) {
      Object.assign(this, {
        name,
        libraryID,
        deleted: false,
        id: collections.length + 1,
        key: `COL${collections.length}`,
      });
    }
    saveTx = async () => void collections.push(this);
  },
  Collections: {
    get: (id) => collections.find((c) => c.id === id),
    getByLibrary: (lib) => collections.filter((c) => c.libraryID === lib),
    getByLibraryAndKey: (lib, key) => collections.find((c) => c.libraryID === lib && c.key === key) ?? false,
  },
  DB: {
    // Both items, or neither
    executeTransaction: async (work) => {
      pending = [];
      const before = new Map(items);
      const tagsBefore = new Set(tags);
      try {
        await work();
      } catch (e) {
        items = before;
        tags = tagsBefore;
        throw e;
      }
      for (const item of pending) Object.assign(item, { saved: structuredClone(item.held), saves: item.saves + 1 });
    },
  },
  DataObjectUtilities: { generateKey: () => `P${nextKey++}` },
  Groups: { getGroupIDFromLibraryID: () => 77 },
  Items: {
    getByLibraryAndKey: (lib, key) => items.get(`${lib}/${key}`) ?? false,
    getByLibraryAndKeyAsync: async (lib, key) => items.get(`${lib}/${key}`) ?? false,
  },
  ItemFields: {
    getID: (name) => FIELDS.indexOf(name) + 1 || false,
    isValidForType: () => true,
    getLocalizedString: (name) => name[0].toUpperCase() + name.slice(1),
  },
  Libraries: { userLibraryID: MINE, get: () => ({ editable }) },
  Tags: { create: (tag) => makeTag(tag) },
  logError: () => {},
};

const stubs = {
  "../ZPrefs": `export default { get: (k, d) => globalThis.__z.get(k) ?? d, set: (k, v) => void globalThis.__z.set(k, v) };`,
  "../Prefs": `const db = () => globalThis.__db;
    export default {
      get: async (k) => db().get(k), set: async (k, v) => void db().set(k, v),
      search: async (w) => Object.fromEntries([...db()].filter(([k]) => k.includes(w))),
    };`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export { default } from "./index"; export * from "./change"; export * from "./store";
      export { default as AiLibrary } from "../AiLibrary";
      export { default as AiWriter } from "../AiLibrary/write";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const Corrections = M.default;

function reference(key, fields, creators = [], libraryID = MINE) {
  const item = new Item("journalArticle");
  Object.assign(item, { key, libraryID });
  Object.assign(item.held, { fields, creators });
  item.saved = structuredClone(item.held);
  items.set(`${libraryID}/${key}`, item);
  return item;
}

const source = [{ url: "https://doi.org/10.1/x" }];
const wants = (field, after) => ({ field, after, sources: source });
const at = (item) => ({ libraryID: item.libraryID, key: item.key });
const records = () => [...items.values()].filter((i) => i.itemType === "instantMessage");
const rakoto = { creatorType: "author", firstName: "Hery", lastName: "Rakoto" };
const rabe = { creatorType: "author", firstName: "Soa", lastName: "Rabe" };

/** Proposes, and gives what to choose the changes by. */
async function propose(item, ...changes) {
  const { fresh } = await Corrections.propose(item, "Claude Code", changes);
  const last = (await M.load(at(item))).at(-1);
  return fresh.map(({ field }) => ({ proposal: last.id, field }));
}
const states = async (item) => (await M.load(at(item))).flatMap((p) => p.changes.map((c) => c.state));

let paper;
beforeEach(() => {
  items = new Map();
  tags = new Set();
  remembered = new Set();
  collections = [];
  editable = true;
  failing = "";
  nextKey = 1;
  globalThis.__z = new Map([["ai-keep-in-zotero", true]]);
  globalThis.__db = new Map();
  paper = reference("PAPER222", { title: "Elders", date: "2021" }, [rakoto]);
});

test("nothing is written before the person accepts; then the reference and its record are", async () => {
  const [pages, date] = await propose(paper, wants("pages", " 75-89 "), wants("date", "2022"));
  assert.deepEqual([paper.saves, records().length, await Corrections.waiting()], [0, 0, 2]);

  await Corrections.accept(at(paper), [pages]);
  assert.deepEqual(paper.saved.fields, { title: "Elders", date: "2021", pages: "75-89" });
  assert.deepEqual(paper.saved.tags, ["corrected by AI"]);
  assert.deepEqual(await states(paper), ["accepted", "waiting"]);
  const [record] = records();
  assert.match(record.getField("title"), /^AI correction · \d{4}-\d\d-\d\d \d\d:\d\d:\d\d · Elders$/);
  assert.match(
    record.getField("abstractNote"),
    /Pages\nBefore: \(empty\)\nAfter: {2}75-89 \nSource: https:\/\/doi\.org\/10\.1\/x$/,
  );
  assert.equal(record.getField("url"), "zotero://select/library/items/PAPER222");
  assert.deepEqual([record.libraryID, collections.map((c) => c.name)], [MINE, ["Ze-Notes AI"]]);

  await assert.rejects(Corrections.accept(at(paper), [pages]), /decided already/);
  await Corrections.accept(at(paper), [date]);
  assert.deepEqual([collections.length, records().length], [1, 2]);
});

test("unless the person has turned it on, nothing is added to Zotero, and undoing works all the same", async () => {
  globalThis.__z.clear();
  const chosen = await propose(paper, wants("pages", "75-89"), wants("date", "2022"));
  await Corrections.accept(at(paper), chosen);
  assert.deepEqual([paper.saved.fields.pages, records().length, collections.length], ["75-89", 0, 0]);
  // Turned on in between: there is no record to add to.
  globalThis.__z.set("ai-keep-in-zotero", "true");
  await Corrections.undo(at(paper), chosen);
  assert.deepEqual([paper.getField("pages"), paper.getField("date"), paper.held.tags], ["", "2021", []]);
  assert.equal(records().length, 0);
});

test("a value changed since is not written over, and stops those chosen with it", async () => {
  const chosen = await propose(paper, wants("pages", "75-89"), wants("date", "2022"));
  paper.held.fields.date = "2019";
  await assert.rejects(Corrections.accept(at(paper), chosen), /Date has changed in Zotero since: nothing was done/);
  assert.deepEqual([paper.saves, paper.getField("pages"), records().length], [0, "", 0]);
  const [{ proposals }] = await Corrections.list();
  assert.deepEqual(
    proposals[0].changes.map((c) => c.standing),
    ["ready", "changed"],
  );
});

test("when Zotero cannot save, neither the reference nor a record is left, and it still waits", async () => {
  const chosen = await propose(paper, wants("pages", "75-89"));
  for (const type of ["journalArticle", "instantMessage"]) {
    failing = type;
    await assert.rejects(Corrections.accept(at(paper), chosen), /disk full/);
    assert.deepEqual([paper.getField("pages"), paper.held.tags, records().length], ["", [], 0]);
  }
  assert.deepEqual(await states(paper), ["waiting"]);
  // Once the disk has room again
  failing = "";
  await Corrections.accept(at(paper), chosen);
  assert.deepEqual([paper.saved.fields.pages, paper.saved.tags], ["75-89", ["corrected by AI"]]);
});

test("undoing puts back the old value, unless the person has typed another", async () => {
  const chosen = await propose(paper, wants("pages", " 75-89 "), wants("date", "2022"));
  await Corrections.accept(at(paper), chosen);
  paper.held.fields.date = "2023";
  await assert.rejects(Corrections.undo(at(paper), [chosen[1]]), /Date has changed/);
  await Corrections.undo(at(paper), [chosen[0]]);
  assert.deepEqual([paper.getField("pages"), paper.getField("date")], ["", "2023"]);
  // Another correction is still there
  assert.deepEqual(paper.held.tags, ["corrected by AI"]);
  assert.deepEqual(await states(paper), ["undone", "accepted"]);
  assert.match(records()[0].getField("abstractNote"), /\n\nUndone \d{4}-.*: Pages$/);
  paper.held.fields.date = "2022";
  await Corrections.undo(at(paper), [chosen[1]]);
  assert.deepEqual([paper.getField("date"), paper.held.tags], ["2021", []]);
});

test("a tag the person had put there stays when all is undone", async () => {
  paper.held.tags = ["corrected by AI"];
  const chosen = await propose(paper, wants("pages", "75-89"));
  await Corrections.accept(at(paper), chosen);
  await Corrections.undo(at(paper), chosen);
  assert.deepEqual(paper.held.tags, ["corrected by AI"]);
});

test("people are one change: one corrected and one added are undone together", async () => {
  const soa = { ...rabe, creatorType: "editor" };
  const chosen = await propose(paper, wants("creators", [{ ...rakoto, firstName: "H." }, soa]));
  await Corrections.accept(at(paper), chosen);
  assert.deepEqual(paper.held.creators, [{ ...rakoto, firstName: "H." }, soa]);
  assert.match(
    records()[0].getField("abstractNote"),
    /Authors and others\nBefore: author Rakoto, Hery\nAfter: author Rakoto, H\.\nAdded: editor Rabe, Soa\nSource/,
  );
  await Corrections.undo(at(paper), chosen);
  assert.deepEqual(paper.held.creators, [rakoto]);
});

test("an organisation is the same person, however it is written", () => {
  const { same } = M;
  const typed = { creatorType: "author", lastName: "Ministère", fieldMode: 1 };
  assert.ok(same([{ creatorType: "author", name: "Ministère" }], [typed]));
  assert.ok(!same([typed], [{ ...typed, creatorType: "editor" }]));
  assert.ok(!same(null, ""));
});

test("what is refused, or waits already, is not proposed again", async () => {
  const [pages] = await propose(paper, wants("pages", "75-89"));
  const again = await Corrections.propose(paper, "Other", [wants("pages", "75-89")]);
  assert.deepEqual([again.fresh.length, again.waiting.length], [0, 1]);
  await Corrections.refuse(at(paper), [pages]);
  const third = await Corrections.propose(paper, "Other", [wants("pages", "75-89"), wants("pages", "75-90")]);
  assert.deepEqual([third.refused.length, third.fresh.map((c) => c.after)], [1, ["75-90"]]);
  assert.equal(paper.saves, 0);
  // The person can still change their mind.
  await Corrections.accept(at(paper), [pages]);
  assert.equal(paper.getField("pages"), "75-89");
});

test("Accept all leaves what needs a look, and goes on after a failure", async () => {
  await propose(paper, wants("pages", "75-89"), wants("date", "2022"));
  await propose(paper, wants("pages", "75-90"));
  const other = reference("OTHER222", { title: "Roof" });
  await propose(other, wants("date", "2001"), wants("url", "https://example.org"));
  other.held.fields.url = "typed since";
  const gone = reference("GONE2222", { title: "Gone" });
  await propose(gone, wants("date", "1999"));
  gone.deleted = true;
  const last = reference("LAST2222", { title: "Last" });
  await propose(last, wants("date", "1998"));

  const done = await Corrections.acceptAll();
  assert.deepEqual(done, {
    changes: 3,
    papers: 3,
    left: 3,
    failed: [{ title: "Gone", why: "This paper is in the trash." }],
  });
  assert.deepEqual([paper.getField("date"), paper.getField("pages")], ["2022", ""]);
  assert.deepEqual([other.getField("url"), last.getField("date"), gone.saves], ["typed since", "1998", 0]);
  assert.equal(await Corrections.waiting(), 4);
});

test("what the person has typed already is taken as done, with nothing saved", async () => {
  await propose(paper, wants("pages", "75-89"));
  paper.held.fields.pages = "75-89";
  const [{ acceptable, proposals }] = await Corrections.list();
  assert.deepEqual([acceptable.length, proposals[0].changes[0].standing], [1, "there"]);
  assert.equal((await Corrections.acceptAll()).changes, 1);
  assert.deepEqual([paper.saves, records().length, await states(paper)], [0, 0, ["accepted"]]);
});

test("of two clicks at the same moment, one is done", async () => {
  const chosen = await propose(paper, wants("pages", "75-89"));
  const both = await Promise.allSettled([1, 2].map(() => Corrections.accept(at(paper), chosen)));
  assert.deepEqual(
    both.map((r) => r.status),
    ["fulfilled", "rejected"],
  );
  assert.equal(records().length, 1);
});

test("a group's paper is told in My Library, and a library that cannot be edited is left alone", async () => {
  const shared = reference("SHARED22", { title: "Shared" }, [], GROUP);
  const chosen = await propose(shared, wants("date", "2020"));
  editable = false;
  await assert.rejects(Corrections.accept(at(shared), chosen), /cannot be changed/);
  editable = true;
  await Corrections.accept(at(shared), chosen);
  const [record] = records();
  assert.deepEqual([record.libraryID, record.getField("url")], [MINE, "zotero://select/groups/77/items/SHARED22"]);
});

test("stored data that is damaged stops nothing, and is put aside, not lost", async () => {
  const place = "correction/1/PAPER222";
  globalThis.__db.set(place, "{not json");
  globalThis.__db.set("correction/1/OTHER222", JSON.stringify([{ version: 1, id: "x" }]));
  assert.deepEqual([await Corrections.waiting(), await Corrections.list()], [0, []]);
  await propose(paper, wants("pages", "75-89"));
  assert.equal(await Corrections.waiting(), 1);
  assert.deepEqual(
    [...globalThis.__db].filter(([k]) => k.startsWith("correction-unread/1/PAPER222/")).map(([, v]) => v),
    ["{not json"],
  );
});

test("only a web address is a link", () => {
  const { webAddress } = M;
  assert.equal(webAddress(" https://doi.org/10.1/x "), "https://doi.org/10.1/x");
  for (const bad of [
    "javascript:alert(1)",
    "file:///C:/x",
    "zotero://select/x",
    "doi.org/10.1/x",
    "https://doi.org@evil.example/",
    "",
  ]) {
    assert.equal(webAddress(bad), null, bad);
  }
});

test("the collection of records is found by its key once renamed, else by its name, and holds what is inside", async () => {
  const { AiLibrary, AiWriter } = M;
  assert.equal(AiLibrary.collection(), null);
  const [own] = await Promise.all([AiWriter.ready(), AiWriter.ready()]);
  assert.equal(collections.length, 1);
  own.name = "Renamed";
  assert.equal(AiLibrary.collection(), own);
  own.name = "Ze-Notes AI";
  globalThis.__z.clear();
  assert.equal(AiLibrary.collection(), own);
  const inside = { id: 20, key: "IN", libraryID: MINE, name: "2026", parentID: own.id };
  const thesis = { id: 21, key: "TH", libraryID: MINE, name: "Thesis" };
  collections.push(inside, thesis);
  assert.deepEqual(
    [inside, thesis].map((c) => AiLibrary.holds(c)),
    [true, false],
  );
  const inCollections = (...ids) => ({ getCollections: () => ids });
  assert.deepEqual(
    [inCollections(20), inCollections(20, 21), inCollections()].map((i) => AiLibrary.isRecord(i)),
    [true, false, false],
  );
});
