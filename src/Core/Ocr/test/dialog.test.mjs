// The dialog with a text read in an image, or translated: what is on the screen and where "Add" saves it belong together,
// what was typed stays, a save that fails is told and leaves nothing behind, and nothing is lost when the table is
// loaded again.
//   node --test src/Core/Ocr/test/dialog.test.mjs
// React draws for real, on a page made for the tests. Zotero, Tesseract and the translators are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { DOMParser, newPage } from "./page.mjs";

const NOTE = 1;
const ANNOTATION = 2;
const IMAGE = 7;
const PAPER = 50;
let items;
let said;
let saves;
let failing;
let edited;
let asked;
let held;
let lastTable = 10;

/** As Zotero's: a save that fails puts the item back as it was saved. */
class Item {
  constructor(id, fields) {
    Object.assign(this, { id, tags: [], libraryID: 1 }, fields);
    this.keep();
  }
  keep = () => void (this.saved = { note: this.note, comment: this.comment });
  hasChanged = () => this.note !== this.saved.note || this.comment !== this.saved.comment;
  isRegularItem = () => this.id === PAPER;
  getNote = () => this.note;
  setNote = (html) => void (this.note = html);
  addTag = (tag) => void this.tags.push(tag);
  get annotationComment() {
    return this.comment;
  }
  set annotationComment(text) {
    this.comment = text.trim();
  }
  async saveTx() {
    await pause(5);
    if (failing-- > 0) {
      Object.assign(this, this.saved);
      throw new Error("The disk is full.");
    }
    this.id ??= 100;
    this.keep();
    saves.push(this.id);
    items.set(this.id, this);
  }
}

const pause = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** Waits for something, however slow the computer; what did not come is told by the check that follows. */
async function until(test) {
  for (const end = Date.now() + 10000; !test() && Date.now() < end; ) await pause(2);
}
const alert = (text) => void said.push(text);
globalThis.DOMParser = DOMParser;
globalThis.window = Object.assign(newPage(), { alert });
globalThis.document = globalThis.window.document;
globalThis.__trial = {
  edit: (id) => void edited.push(id),
  /** An answer, at once or when the test lets it come. */
  answer: async (value) => {
    asked += 1;
    if (held) await new Promise((resolve) => held.push(resolve));
    return value;
  },
};
globalThis.Zotero = {
  Item: class extends Item {
    constructor() {
      super(undefined, { note: "" });
    }
  },
  Items: {
    getIDFromLibraryAndKey: (library) => (library === 1 ? IMAGE : false),
    get: (id) => items.get(Number(id)) ?? false,
  },
  Collections: { get: (id) => (/^\d+$/.test(id) ? { id, libraryID: 1, name: `Table ${id}` } : false) },
  Libraries: { userLibraryID: 1 },
  Prefs: { get: () => undefined },
  getMainWindow: () => ({ alert }),
  logError: () => {},
};

const stubs = {
  "../Ocr/Tesseract": `export default { run: (image) => globalThis.__trial.answer({ text: "Read in " + image }) }; export const MISSING = "";`,
  "../Translation/Google": `export default { translate: (text) => globalThis.__trial.answer(["Translated: " + text]) };`,
  "../Translation/DeepL": `export default {};`,
  "../ZPrefs": `export default { get: (_, d) => d };`,
  "../TablePrefs": `export default {};`,
  "./AiPrompt": `export default { resolvetarget: (_, { target }) => target }; export const whyfailed = 0;`,
  "./NoteActions": `export default { editnote: ({ data }) => globalThis.__trial.edit(data.noteid) };`,
  "../Actions/NoteActions": `export default {};`,
  "./Reload": `export default { reload() {} };`,
  "./Dialog.module.css": `export default {};`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import WaitingTexts from "../../Components/Dialog/WaitingTexts";
      export { default as Ocr } from "../Actions/Ocr";
      export { default as Translate } from "../Actions/Translate";
      export const draw = (page) => createRoot(page.root).render(<WaitingTexts collectionid={page.table} />);`,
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
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { Ocr, Translate, draw } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** What the menus of a table do, with the callbacks of the page they were opened in: it can be gone at the end. */
const reads = {
  note: ({ table }) =>
    Ocr.ocrnote(
      { data: { service: "Tesseract", event: { target: { dataset: { attachmentKey: "K" } } }, callback: gone } },
      { collectionid: table, libraryid: "1" },
    ),
  annotation: ({ table }) =>
    Ocr.ocrannotation(
      { data: { service: "Tesseract", annotationid: ANNOTATION, annotationimage: "scan.png", callback: gone } },
      { collectionid: table },
    ),
  quote: ({ table }) =>
    Translate.translateannotation(
      { data: { service: "Google", annotationid: ANNOTATION, annotationtext: "a quote", callback: gone } },
      { collectionid: table },
    ),
  /** A translation asked from a cell: of its note, of an annotation's comment, or of all of it. */
  cell: ({ table }, data = {}, dataset = {}) => {
    const context = {
      setLoadingMessage() {},
      setIsLoading: (loading) => loading || gone(),
    };
    const target = { innerText: "a cell", dataset };
    const item = { data: { service: "Google", target: "cell", context, ...data } };
    return Translate.translate(item, { target, column: "Findings", collectionid: table, itemid: PAPER }, null);
  },
};
/** As what belongs to a page that was replaced. */
const gone = () => {
  throw new TypeError("can't access dead object");
};
async function open(page, name, ...args) {
  const before = areas(page).length;
  void reads[name](page, ...args);
  await until(() => areas(page).length > before);
  // The dialog listens for keys just after it is drawn.
  await until(() => [...page.document.listeners].some(([type]) => type === "keydown"));
}
const areas = (page) => page.root.all("textarea");
const shown = (page) => areas(page).map((e) => e.value);
const buttons = (page) => page.root.all("button").filter((e) => /^Add/.test(e.textContent));
const labels = (page) => buttons(page).map((b) => b.textContent);
const cross = (page) => page.root.all("button").find((e) => !/^Add/.test(e.textContent));
async function type(page, text, index = 0) {
  page.types(areas(page)[index], text);
  await pause();
}
/** Presses "Add", then waits for the save, or for what is said when it fails. */
async function add(page, index = 0) {
  const before = said.length;
  page.does("click", buttons(page)[index]);
  await until(() => said.length > before || labels(page)[index] === "Added");
  await until(() => !buttons(page).some((b) => b.disabled && b.textContent === "Add"));
}
async function close(page) {
  page.does("click", cross(page));
  await until(() => areas(page).length === 0);
}
/** Draws a table, and waits for the texts its dialog should open with. */
async function drawn(page, table, texts = 0) {
  page.table = table;
  // As each table does: the engine's own page is that of the last one drawn.
  Object.assign(globalThis, { window: Object.assign(page, { alert }), document: page.document });
  draw(page);
  await until(() => page.heard.some(([type]) => type === "pagehide"));
  await until(() => areas(page).length >= texts);
  // Time for a text too many
  await pause();
  return page;
}
/** A table opened in a tab of its own. */
const newTable = (table = String(lastTable++), texts = 0) => drawn(newPage(), table, texts);
/** The same table in the same tab, as any reload draws it. */
function loadAgain(page, texts = 0) {
  page.leave();
  return drawn(newPage(page.frameElement), page.table, texts);
}
function closeTab(page) {
  page.frameElement.isConnected = false;
  page.leave();
}

const IN_NOTE = (text) => `Mine<br><b>[OCR]</b><br>${text}<br>`;
const IN_COMMENT = (text, title = "OCR") => `Mine\n\n<b>[[${title}]]</b>\n${text}`;
let page;
let note;
let annotation;
beforeEach(async () => {
  note = new Item(NOTE, { note: "Mine" });
  annotation = new Item(ANNOTATION, { comment: "Mine" });
  items = new Map([
    [NOTE, note],
    [ANNOTATION, annotation],
    [PAPER, new Item(PAPER, {})],
    [IMAGE, { getFilePath: () => "page.png", parentItem: note }],
  ]);
  said = [];
  saves = [];
  failing = 0;
  edited = [];
  asked = 0;
  held = null;
  page = await newTable();
});

test("one text is shown, added where it belongs, and the table is loaded again", async () => {
  await open(page, "note");
  assert.deepEqual(shown(page), ["Read in page.png"]);
  await add(page);
  assert.deepEqual([note.saved.note, saves, page.reloads], [IN_NOTE("Read in page.png"), [NOTE], 1]);
});

test("an image is read in the table of a library, which is no collection", async () => {
  page = await newTable("library-1");
  await open(page, "note");
  await add(page);
  assert.equal(note.saved.note, IN_NOTE("Read in page.png"));
});

test("a second text goes under the first, which keeps what was typed, and each is added to its own place", async () => {
  for (const [second, text, title] of [
    ["annotation", "Read in scan.png", "OCR"],
    ["quote", "Translated: a quote", "Translation"],
  ]) {
    Object.assign(note, { note: "Mine" });
    Object.assign(annotation, { comment: "Mine" });
    page = await newTable();
    await open(page, "note");
    await type(page, "Typed by hand");
    await open(page, second);
    assert.deepEqual(shown(page), ["Typed by hand", text]);

    await add(page, 0);
    // The other is not added yet: the table is not loaded again, which would close the dialog.
    assert.deepEqual([note.saved.note, annotation.comment, page.reloads], [IN_NOTE("Typed by hand"), "Mine", 0]);
    assert.deepEqual(labels(page), ["Added", "Add"]);
    await add(page, 1);
    assert.deepEqual([annotation.saved.comment, page.reloads], [IN_COMMENT(text, title), 1]);
  }
  assert.deepEqual([saves, said], [[NOTE, ANNOTATION, NOTE, ANNOTATION], []]);
});

test("closing with a text left adds only what was added, and shows it", async () => {
  await open(page, "note");
  await open(page, "annotation");
  await add(page, 1);
  assert.equal(page.reloads, 0);
  await close(page);
  assert.deepEqual([saves, note.note, page.reloads], [[ANNOTATION], "Mine", 1]);
});

test("a frame that goes inside the table, as the comment editor's, leaves the dialog of the texts working", async () => {
  page.frameGoes();
  await open(page, "note");
  assert.deepEqual([shown(page), said], [["Read in page.png"], []]);
  await add(page);
  assert.deepEqual([saves, page.reloads], [[NOTE], 1]);
});

test("a dialog closed by the person does not come back, and leaves nothing to the next", async () => {
  for (const shut of [close, (page) => page.presses("Escape")]) {
    await open(page, "note");
    await type(page, "Typed by hand");
    await shut(page);
    await until(() => areas(page).length === 0);
    page = await loadAgain(page);
    assert.deepEqual(shown(page), []);
    await open(page, "annotation");
    assert.deepEqual([shown(page), page.reloads], [["Read in scan.png"], 0]);
    await close(page);
  }
  assert.deepEqual([saves, said], [[], []]);
});

test("Escape in another table closes nothing here", async () => {
  const other = await newTable();
  await open(page, "note");
  await open(other, "annotation");
  other.presses("Escape");
  await until(() => areas(other).length === 0);
  await pause();
  assert.deepEqual([shown(page), shown(other)], [["Read in page.png"], []]);
  page.presses("Escape");
  await until(() => areas(page).length === 0);
  assert.deepEqual(shown(page), []);
});

test("texts still on their way when the table is loaded again are shown once it is drawn", async () => {
  held = [];
  void reads.note(page);
  void reads.quote(page);
  void reads.cell(page);
  await until(() => held.length === 3);
  // One comes before the table is drawn again, the others after.
  page.leave();
  held[0]();
  await pause();
  page = await drawn(newPage(page.frameElement), page.table, 1);
  assert.deepEqual(shown(page), ["Read in page.png"]);
  held[1]();
  held[2]();
  await until(() => areas(page).length === 3);
  assert.deepEqual(shown(page), ["Read in page.png", "Translated: a quote", "Translated: a cell"]);

  await add(page, 0);
  await add(page, 1);
  assert.deepEqual(
    [note.saved.note, annotation.saved.comment],
    [IN_NOTE("Read in page.png"), IN_COMMENT("Translated: a quote", "Translation")],
  );
  assert.deepEqual([asked, said, page.reloads], [3, [], 0]);
});

test("texts in the open dialog come back with what was typed, and are added once", async () => {
  await open(page, "note");
  await open(page, "annotation");
  await type(page, "Typed by hand", 0);
  page = await loadAgain(page, 2);
  assert.deepEqual(
    [shown(page), labels(page)],
    [
      ["Typed by hand", "Read in scan.png"],
      ["Add", "Add"],
    ],
  );

  await add(page, 0);
  assert.deepEqual([note.saved.note, page.reloads], [IN_NOTE("Typed by hand"), 0]);
  // What was added is in the table now: only the other is left.
  page = await loadAgain(page, 1);
  assert.deepEqual([shown(page), page.reloads], [["Read in scan.png"], 0]);
  await add(page);
  assert.equal(page.reloads, 1);
  page = await loadAgain(page);
  assert.deepEqual([shown(page), page.reloads], [[], 0]);
  assert.deepEqual([saves, asked, said], [[NOTE, ANNOTATION], 2, []]);
});

test("a table loaded again during a save shows its end, good or bad, and saves once", async () => {
  for (const fails of [0, 1]) {
    page = await newTable();
    Object.assign(note, { note: "Mine" }).keep();
    saves = [];
    await open(page, "note");
    let finish;
    const { saveTx } = note;
    note.saveTx = async () => {
      await new Promise((resolve) => (finish = resolve));
      return saveTx.call(note);
    };
    failing = fails;
    page.does("click", buttons(page)[0]);
    await until(() => finish);
    delete note.saveTx;
    page = await loadAgain(page, 1);
    assert.deepEqual([labels(page), buttons(page)[0].disabled], [["Add"], true]);
    page.does("click", buttons(page)[0]);
    finish();
    await until(() => (fails ? said.length && !buttons(page)[0].disabled : page.reloads));
    assert.deepEqual([saves.length, said.length, page.reloads], fails ? [0, 1, 0] : [1, 0, 1]);
    if (fails) {
      await add(page);
      assert.deepEqual([saves, note.saved.note], [[NOTE], IN_NOTE("Read in page.png")]);
    }
  }
});

test("a save that ends while the page is being loaded has the table loaded once more", async () => {
  await open(page, "note");
  page.does("click", buttons(page)[0]);
  page.leave();
  await until(() => saves.length);
  await pause();
  page = await drawn(newPage(page.frameElement), page.table);
  await until(() => page.reloads);
  assert.deepEqual([shown(page), page.reloads], [[], 1]);
  page = await loadAgain(page);
  assert.equal(page.reloads, 0);
});

test("a text that comes after the tab was closed is told, and shown when the table is opened again", async () => {
  held = [];
  void reads.note(page);
  await until(() => held.length);
  closeTab(page);
  const other = await newTable();
  held[0]();
  await until(() => said.length);
  assert.deepEqual(said, [
    `A text is ready, but its table “Table ${page.table}” was closed. Open that table again to see the text, before closing Zotero.`,
  ]);
  assert.deepEqual(shown(other), []);
  page = await newTable(page.table, 1);
  assert.deepEqual([shown(page), shown(other), asked], [["Read in page.png"], [], 1]);
  await add(page);
  assert.deepEqual([saves, page.reloads, other.reloads], [[NOTE], 1, 0]);
});

test("a table with nothing waiting is drawn without its dialog, and not loaded again", async () => {
  assert.deepEqual([areas(page).length, page.root.all("h3").length, page.reloads, said], [0, 0, 0, []]);
});

test("a save that fails is told, keeps the text, and leaves nothing for a later save", async () => {
  for (const [name, item, now] of [
    ["note", note, () => note.note],
    ["annotation", annotation, () => annotation.comment],
    ["quote", annotation, () => annotation.comment],
    ["cell", note, () => note.note],
  ]) {
    page = await newTable();
    Object.assign(item, { note: "Mine", comment: "Mine" }).keep();
    const before = now();
    await open(page, name, ...(name === "cell" ? [{ noteid: NOTE }] : []));
    await type(page, "Typed by hand");
    failing = 1;
    await add(page);
    assert.deepEqual(said.splice(0), ["The text could not be added. It is still in the dialog.\n\nThe disk is full."]);
    assert.deepEqual([shown(page), now(), item.hasChanged()], [["Typed by hand"], before, false]);
    assert.deepEqual([saves, page.reloads], [[], 0]);

    await add(page);
    assert.equal(now().split("Typed by hand").length, 2);
    assert.deepEqual([saves.splice(0), said, page.reloads], [[item.id], [], 1]);
  }
});

test("a note or an annotation that is gone is told", async () => {
  await open(page, "note");
  await open(page, "annotation");
  items.clear();
  await add(page, 0);
  await add(page, 1);
  assert.deepEqual(said, [
    "The text could not be added. It is still in the dialog.\n\nThe note is no longer in Zotero.",
    "The text could not be added. It is still in the dialog.\n\nThe annotation is no longer in Zotero.",
  ]);
  assert.equal(shown(page).length, 2);
});

test("Add pressed twice adds once", async () => {
  await open(page, "note");
  await open(page, "annotation");
  for (const index of [0, 1]) {
    const button = buttons(page)[index];
    page.does("click", button);
    page.does("click", button);
    await until(() => labels(page)[index] === "Added");
    page.does("click", button);
    await pause();
  }
  assert.deepEqual([saves, page.reloads], [[NOTE, ANNOTATION], 1]);
  assert.deepEqual([note.note, annotation.comment], [IN_NOTE("Read in page.png"), IN_COMMENT("Read in scan.png")]);
});

test("two tables do not mix: each has its texts, and only the one added to is loaded again", async () => {
  const other = await newTable();
  await open(page, "note");
  await open(other, "annotation");
  assert.deepEqual([shown(page), shown(other)], [["Read in page.png"], ["Read in scan.png"]]);
  await add(page);
  assert.deepEqual([saves, page.reloads, other.reloads], [[NOTE], 1, 0]);
  // Loaded again, each finds its own.
  const [again, otherAgain] = [await loadAgain(page), await loadAgain(other, 1)];
  assert.deepEqual([shown(again), shown(otherAgain)], [[], ["Read in scan.png"]]);
});

test("translations are saved in the form they had", async () => {
  await open(page, "cell", { target: "note", noteid: NOTE });
  await type(page, "One\nTwo");
  await add(page);
  assert.equal(note.saved.note, "Mine<br><b>[[Translation: note]]</b><br><p>One<br/>Two</p><br>");

  page = await newTable();
  await open(page, "cell", { target: "comment" }, { annotationid: String(ANNOTATION) });
  await add(page);
  assert.equal(annotation.saved.comment, IN_COMMENT("Translated: a cell", "Translation: comment"));
});

test("a cell's translation becomes a note, opened when no other text waits", async () => {
  const text = "[[Translation: cell]]<br/>Translated: a cell";
  await open(page, "cell");
  await add(page);
  const made = items.get(100);
  // The note's window loads the table again when it is closed.
  assert.deepEqual([made.saved.note, made.parentID, made.tags], [text, PAPER, ["Findings"]]);
  assert.deepEqual([edited, page.reloads, buttons(page)[0].disabled], [[100], 0, true]);

  page = await newTable();
  await open(page, "cell");
  await open(page, "note");
  await add(page, 0);
  assert.deepEqual([edited, page.reloads], [[100], 0]);
  await add(page, 1);
  assert.deepEqual([edited, page.reloads], [[100], 1]);
});
