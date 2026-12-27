// What a paper gives to its row of the table: its date, its files, its notes by tag, whatever the tags are called.
//   node --test "src/Core/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// The library that cleans a text asks for modules of node.
globalThis.require = createRequire(import.meta.url);
const { outputFiles } = await build({
  stdin: {
    contents: `export { default as Data } from "./Data";
      export { default as Format } from "./Format";
      export { default as Utils } from "./Utils";
      export { buildMatrix } from "./Bridge/matrix";
      export { default as YDocx } from "./Exporter/YDocx";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/(AiLibrary|TablePrefs|Html2Docx)$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export default { collection: () => null, get: async (_, __, or) => or };",
        }));
      },
    },
  ],
});
const { Data, Format, Utils, YDocx, buildMatrix } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const GROUP = 5;
let items;
let label;
let children;
let nextID;

globalThis.Zotero = {
  Prefs: { get: (key) => (key.endsWith("untagged-column-label") ? label : undefined) },
  Items: { get: (id) => items.get(Number(id)), getFirstCreatorFromData: (_, [name]) => name },
  ItemTypes: { getName: () => "journalArticle" },
  Libraries: { get: (id) => (id === GROUP ? { isGroup: true, groupID: 77 } : { isGroup: false }) },
  Collections: { get: () => ({ id: 3, getChildItems: () => children, getChildCollections: () => [] }) },
  log() {},
};

const add = (fields) => {
  const item = { id: nextID++, libraryID: 1, isNote: () => false, isAttachment: () => false, ...fields };
  item.getID = () => item.id;
  items.set(item.id, item);
  return item;
};
const note = (html, ...tags) =>
  add({
    key: "NOTE2345",
    isNote: () => true,
    isAnnotation: () => false,
    getNote: () => html,
    getTags: () => tags.map((tag) => ({ tag })),
  });
const paper = ({ notes = [], files = [], libraryID = 1, ...fields } = {}) =>
  add({
    libraryID,
    itemTypeID: 1,
    key: "PAPER234",
    getField: (name) => fields[name] ?? "",
    getCreators: () => ["Rakoto"],
    getNotes: () => notes.map((n) => n.id),
    getAttachments: () => files.map((f) => f.id),
  });
const file = () =>
  add({
    key: "FILE2345",
    attachmentContentType: "application/pdf",
    isFileAttachment: () => true,
    getAnnotations: () => [],
  });
const textsOf = (cell) => cell.filter((entry) => entry.type === "note").map((entry) => entry.text);

beforeEach(() => {
  items = new Map();
  label = undefined;
  nextID = 10;
  children = [];
});

test("a date without a year shows what was typed, not 0000", () => {
  const dates = {
    "2021-03-00 March 2021": "2021",
    "0000-00-00 in press": "in press",
    "0000-03-00 March": "March",
    "0000-00-00 ": "n.d",
    "": "n.d",
  };
  for (const [date, shown] of Object.entries(dates)) assert.equal(Format.date(paper({ date })), shown);
  const press = paper({ date: "0000-00-00 in press" });
  assert.equal(Format.source(press), "Rakoto (in press)");
  assert.equal(Format.source(press, "3", false), "(Rakoto in press, p. 3)");
});

test("a date typed with signs of HTML shows them", async () => {
  const row = await Data.format(paper({ date: "0000-00-00 <draft> & more" }));
  assert.equal(row.date[0].text, "&lt;draft&gt; &amp; more");
});

test("a file is named by the authors as they are written", () => {
  const item = { ...paper({ date: "2021-00-00 2021" }), getCreators: () => ["Rakoto & Fils"] };
  assert.equal(YDocx.basenamefor(item, 0), "Rakoto & Fils (2021)");
});

test("papers in press by the same author have different file names", () => {
  const names = ["Rakoto (in press)", "Rakoto (in press)", "Soa (2021)", "Soa (2021)", "Rabe (in press)"];
  assert.deepEqual(YDocx.assignfilenames(names), [
    "Rakoto (in press-a)",
    "Rakoto (in press-b)",
    "Soa (2021a)",
    "Soa (2021b)",
    "Rabe (in press)",
  ]);
  assert.equal(YDocx.basenamefor(paper({ date: "0000-00-00 Spring/Summer" }), 0), "Rakoto (SpringSummer)");
});

test("a file of a group has the address Zotero opens", () => {
  const address = (libraryID) => Format.zpaths(paper({ files: [file()], libraryID }))[0].value;
  assert.equal(address(GROUP), "zotero://open-pdf/groups/77/items/FILE2345");
  assert.equal(address(1), "zotero://open-pdf/library/items/FILE2345");
});

test("a tag called itemtype has its notes after the type, which stays known", async () => {
  const plain = await Data.format(paper({ notes: [note("Mine", "Method")] }));
  assert.equal(plain.itemtype, "journalArticle");
  const row = await Data.format(paper({ notes: [note("One", "itemtype"), note("Two", "itemtype")] }));
  assert.equal(row.itemtype[0].text, "journalArticle");
  assert.deepEqual(textsOf(row.itemtype), ["One", "Two"]);
  assert.deepEqual([Data.typeOf(plain), Data.typeOf(row), Data.typeOf({})], ["journalArticle", "journalArticle", ""]);
});

test("programs are given the same type either way", async () => {
  children = [paper({ notes: [note("One", "itemtype")] }), paper({ notes: [note("Two", "Method")] })];
  const { rows } = await buildMatrix({ id: 3, libraryID: 1, key: "COLL2345", name: "Thesis" });
  assert.deepEqual(
    rows.map((row) => row.fields.itemtype),
    ["journalArticle", "journalArticle"],
  );
});

test("the notes of a tag named like a part of every object are not lost", async () => {
  const tags = ["__proto__", "constructor", "toString", "hasOwnProperty"];
  const row = await Data.format(paper({ notes: tags.map((tag) => note(tag, tag)) }));
  for (const tag of tags) {
    assert.ok(Object.keys(row).includes(tag), tag);
    assert.deepEqual(textsOf(row[tag]), [tag]);
  }
  assert.equal(row.NoTags, undefined);
});

test("programs are given the notes of such a tag too", async () => {
  const tags = ["__proto__", "constructor"];
  children = [paper({ notes: tags.map((tag) => note(tag, tag)) })];
  const { rows } = await buildMatrix({ id: 3, libraryID: 1, key: "COLL2345", name: "Thesis" });
  const { cells } = JSON.parse(JSON.stringify(rows[0]));
  assert.deepEqual(
    Object.entries(cells).map(([tag, [cell]]) => [tag, cell.html]),
    tags.map((tag) => [tag, tag]),
  );
});

test("notes without a tag are in the column of the person's own name", async () => {
  for (const [set, column] of [
    [undefined, "Untagged"],
    ["", "Untagged"],
    ["Sans titre", "Sans titre"],
  ]) {
    label = set;
    assert.equal(Format.untaggedlabel(), column);
    assert.deepEqual(textsOf((await Data.format(paper({ notes: [note("Mine")] })))[column]), ["Mine"]);
  }
});

test("a note or a file erased while the table is read is left out, and the rest is shown", async () => {
  const [first, gone, last] = ["First", "Gone", "Last"].map((text) => note(text));
  const pdf = file();
  const read = first.getNote;
  first.getNote = () => {
    items.delete(gone.id);
    items.delete(pdf.id);
    return read();
  };
  const data = await Format.tagged(paper({ notes: [first, gone, last], files: [pdf] }));
  assert.deepEqual(textsOf(data.Untagged), ["First", "Last"]);
});

test("signs that the table's page refuses are left out, and only those", async () => {
  const bad = "\u0001\u000b\u001f\ud83d\ufffe\uffff";
  const good = "a\tb\nc é 日本 \u{1f600} \ue000\ufffd";
  assert.equal(Utils.toxhtml(`${bad}${good}${bad}`), good);
  assert.equal(Format.clean(`x${bad}y`), "xy");
  const mine = note(`<p>One\ufffe two \u{1f600}</p>`, "Method");
  assert.deepEqual(textsOf((await Data.format(paper({ notes: [mine] }))).Method), ["<p>One two \u{1f600}</p>"]);
  // Only what is shown: the note is as it was
  assert.match(mine.getNote(), /\ufffe/);
});

test("a link into Zotero keeps its address, and no other link does", () => {
  const inside = '<a href="zotero://open-pdf/library/items/PDF1?annotation=MARK1">[1]</a>';
  assert.equal(Utils.toxhtml(inside.replace("<a", '<a onclick="x()" title="t"')), inside);
  for (const address of ["https://example.org/", "javascript:x()", "other.html", "ZOTERO://x", " zotero://x"]) {
    assert.equal(Utils.toxhtml(`<a href="${address}">word</a>`), "<a>word</a>");
  }
});
