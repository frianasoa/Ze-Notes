// The names of Zotero's own columns, on the screen and in what is exported. The person's own are never changed.
//   node --test "src/Core/test/columnnames.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let chosen;
globalThis.stand = { zprefs: { get: (key) => (key === "column-names" ? chosen : assert.fail(key)) } };
const stubs = { "./ZPrefs": "export default stand.zprefs;" };
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../ColumnNames.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: ColumnNames } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const own = [{ type: "native-field", text: "x" }];
const NOTE = { type: "note", noteid: 1 };
const FIELDS = ["source", "title", "journal", "date", "publisher", "bookTitle", "key", "zpaths", "id", "itemid"];
const row = (more = {}) => ({
  ...Object.fromEntries(FIELDS.map((field) => [field, own])),
  itemtype: "book",
  ...more,
});

beforeEach(() => (chosen = "screen"));

test("Zotero's fields have readable names, a theme keeps its own", () => {
  const rows = [row({ NoTags: "true" }), row({ Method: [NOTE], bookish: [NOTE] })];
  const names = Object.fromEntries(Object.keys({ ...rows[0], ...rows[1] }).map((c) => [c, ColumnNames.of(c, rows)]));
  assert.deepEqual(names, {
    ...{ source: "Source", title: "Title", journal: "Journal", date: "Date", publisher: "Publisher" },
    ...{ bookTitle: "Book title", itemtype: "Type", key: "Zotero key", zpaths: "Attachments", NoTags: "No notes" },
    ...{ id: "Zotero number", itemid: "itemid", Method: "Method", bookish: "bookish" },
  });
  assert.equal(ColumnNames.of("constructor", rows), "constructor");
});

test("a tag, or the label chosen for the untagged notes, is not renamed, nor given twice", () => {
  // In the field's own column, since it has the field's name
  assert.equal(ColumnNames.of("title", [row(), row({ title: [...own, NOTE] })]), "title");
  assert.equal(ColumnNames.of("NoTags", [row({ NoTags: [NOTE] })]), "NoTags");
  // Beside the field
  const rows = [row({ Title: [NOTE] })];
  assert.deepEqual([ColumnNames.of("title", rows), ColumnNames.of("Title", rows)], ["title", "Title"]);
  assert.equal(ColumnNames.of("date", rows), "Date");
});

test("as stored when it is chosen; readable for a choice that is not known", () => {
  const rows = [row()];
  chosen = "internal";
  assert.deepEqual([ColumnNames.of("bookTitle", rows), ColumnNames.twins(rows)], ["bookTitle", []]);
  for (chosen of ["exports", "?", undefined]) assert.equal(ColumnNames.of("bookTitle", rows), "Book title");
});

test("the second number is a twin, unless the person has notes there", () => {
  assert.deepEqual(ColumnNames.twins([row()]), ["itemid"]);
  assert.deepEqual(ColumnNames.twins([row({ itemid: [...own, NOTE] })]), []);
});

/** A table with one title renamed, and a note with a table of its own. */
function drawn() {
  const written = [];
  const table = {};
  const name = (closest) => ({
    dataset: { exported: "bookTitle" },
    textContent: "Book title",
    closest: (selector) => closest[selector] ?? null,
    replaceWith: (text) => written.push(text),
  });
  const names = [name({ table, thead: {} }), name({ table: {}, thead: {} }), name({ table })];
  table.querySelectorAll = (selector) => (assert.equal(selector, "[data-exported]"), names);
  return { table, written };
}

test("exported as stored, unless readable names are chosen there too", () => {
  for (const [value, title] of [
    ["screen", "bookTitle"],
    ["exports", "Book title"],
    [undefined, "bookTitle"],
  ]) {
    chosen = value;
    const { table, written } = drawn();
    ColumnNames.toexport(table);
    assert.deepEqual(written, [title]);
    // In Word, what the screen says: with "As stored", it says the stored name too
    const word = drawn();
    ColumnNames.toexport(word.table, true);
    assert.deepEqual(word.written, ["Book title"]);
  }
});
