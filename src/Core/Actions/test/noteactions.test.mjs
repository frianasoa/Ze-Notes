// "Delete note" moves a note to Zotero's trash, "New note" is kept on any row, a comment is saved from its editor;
// what cannot be done is said.
//   node --test src/Core/Actions/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let said;
let trashed;
let reloads;
let yes;
let refusal;
let recovers;
let forgets;
let items;
let opened;
let label;

const MINE = 1;
const GROUP = 5;
const collections = new Map([
  [3, { id: 3, libraryID: MINE, name: "Thesis" }],
  [4, { id: 4, libraryID: GROUP, name: "Shared" }],
]);

/** An item that refuses what Zotero refuses. */
class Item {
  constructor(type) {
    Object.assign(this, { itemType: type, libraryID: null, html: "", tags: [], collections: [], parentID: false });
  }
  isRegularItem = () => !["note", "attachment", "annotation"].includes(this.itemType);
  setNote = (html) => void (this.html = html);
  addTag = (tag) => void this.tags.push(tag);
  addToCollection(id) {
    if (!collections.has(Number(id))) throw new Error(`Invalid collection '${id}'`);
    this.collections.push(Number(id));
  }
  // A comment is saved only when it is marked as changed, and it is not when it is what Zotero holds already.
  get annotationComment() {
    return this.held ?? null;
  }
  set annotationComment(text) {
    if (this.held === text) return;
    this.held = text;
    this.changed = true;
  }
  // The mark is gone, and the text stays.
  reload = async () => void (this.changed = false);
  async saveTx() {
    await new Promise((r) => setTimeout(r, 1));
    if (refusal) {
      if (recovers) Object.assign(this, { held: this.savedComment, changed: false });
      throw new Error(refusal);
    }
    if (forgets-- > 0) await this.reload();
    this.libraryID ??= MINE;
    if (this.parentID) {
      const parent = items.get(Number(this.parentID));
      if (parent?.libraryID !== this.libraryID) throw new Error("Parent item not found");
      if (!parent.isRegularItem()) throw new Error("Parent item must be a regular item");
    }
    if (this.changed) this.savedComment = this.held;
    this.changed = false;
    this.id ??= 100 + items.size;
    items.set(this.id, this);
  }
}

globalThis.__reload = () => void reloads++;
// The library that cleans a comment asks for modules of node.
globalThis.require = createRequire(import.meta.url);
globalThis.Zotero = {
  Prefs: { get: (key) => (key.endsWith("untagged-column-label") ? label : undefined) },
  DB: { valueQueryAsync: async (_, [id]) => items.get(id).savedComment ?? false },
  getMainWindow: () => ({ confirm: (text) => (said.push(text), yes), alert: (text) => void said.push(text) }),
  logError: () => {},
  Item,
  Collections: { get: (id) => collections.get(id) ?? false },
  Libraries: { userLibraryID: MINE },
  Items: {
    get: (id) => items.get(Number(id)) ?? false,
    erase: async () => assert.fail("erased for good"),
    trashTx: async (ids) => {
      if (refusal) throw new Error(refusal);
      trashed.push(ids);
    },
  },
};

const stubs = {
  react: `export default {
    createElement: (type, props) => ({ type, props }),
    cloneElement: (element, props) => ({ ...element, props: { ...element.props, ...props } }),
  };`,
  "../../Components/Dialog/AnnotationCommentEditor": `export default {};`,
  "./Reload": `export default { reload: () => globalThis.__reload() };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../NoteActions.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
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
const { default: NoteActions } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
NoteActions.editnote = ({ data }) => void opened.push(data.noteid);

async function deletenote(noteid) {
  NoteActions.deletenote({ data: { noteid } }, {});
  await new Promise((r) => setTimeout(r, 1));
}

beforeEach(() => {
  said = [];
  trashed = [];
  reloads = 0;
  yes = true;
  refusal = "";
  recovers = true;
  forgets = 0;
  items = new Map();
  opened = [];
  label = undefined;
});

test("a note goes to the trash, also when its ID comes from the page as text", async () => {
  await deletenote("12");
  await deletenote(13);
  assert.deepEqual([trashed, reloads], [[[12], [13]], 2]);
  assert.deepEqual([...new Set(said)], ["Move this note to the trash?"]);
});

test("nothing is done without a yes", async () => {
  yes = false;
  await deletenote("12");
  assert.deepEqual([trashed, reloads, said.length], [[], 0, 1]);
});

test("a note that cannot be moved is told, and the table is left as it is", async () => {
  refusal = "Item 5/ABCD2345 is not editable";
  await deletenote("12");
  assert.equal(said[1], "The note could not be moved to the trash.\n\nItem 5/ABCD2345 is not editable");
  assert.deepEqual([said.length, reloads], [2, 0]);
});

async function make(type, fields = {}) {
  const item = Object.assign(new Item(type), { libraryID: MINE }, fields);
  await item.saveTx();
  return item;
}
/** "New note" in a cell of the column "Findings", and the notes there are since. */
async function createnote(celldata, ...more) {
  const before = new Set(items.keys());
  NoteActions.createnote({}, { collectionid: "3", libraryid: "1", column: "Findings", ...celldata }, null, ...more);
  await new Promise((r) => setTimeout(r, 10));
  return [...items.values()].filter((i) => !before.has(i.id));
}
const told = (note) => [note.libraryID, note.parentID && Number(note.parentID), note.collections, note.tags];

test("a new note on a paper goes under it, and is opened", async () => {
  const paper = await make("journalArticle", { collections: [3] });
  const [note] = await createnote({ itemid: String(paper.id) });
  assert.deepEqual(told(note), [MINE, paper.id, [], ["Findings"]]);
  assert.equal(note.html, "<p>&lt;&lt;Findings&gt;&gt;</p>\n<p>New Note</p>");
  const [given] = await createnote({ itemid: String(paper.id) }, "[[Translation: cell]]<br/>Oui", ["A", "B"]);
  assert.deepEqual([given.html, given.tags], ["[[Translation: cell]]<br/>Oui", ["A", "B"]]);
  assert.deepEqual([opened, said], [[note.id, given.id], []]);
});

test("a new note on a PDF or a note by itself stands in the table's collection", async () => {
  for (const type of ["attachment", "note"]) {
    // Wherever it is itself: here in no collection of the table, as when it is in a subcollection.
    const alone = await make(type);
    const [note] = await createnote({ itemid: String(alone.id) });
    assert.deepEqual(told(note), [MINE, false, [3], ["Findings"]]);
    assert.equal(opened.at(-1), note.id);
  }
  assert.deepEqual(said, []);
});

test("in a whole library or a group, a new note is in that library", async () => {
  const mine = await make("attachment");
  const [first] = await createnote({ itemid: String(mine.id), collectionid: "library-1" });
  assert.deepEqual(told(first), [MINE, false, [], ["Findings"]]);
  const shared = await make("attachment", { libraryID: GROUP });
  const [second] = await createnote({ itemid: String(shared.id), collectionid: "group-5", libraryid: "5" });
  assert.deepEqual(told(second), [GROUP, false, [], ["Findings"]]);
  const [third] = await createnote({ itemid: String(shared.id), collectionid: "4", libraryid: "5" });
  assert.deepEqual(told(third), [GROUP, false, [4], ["Findings"]]);
  const paper = await make("book", { libraryID: GROUP });
  const [fourth] = await createnote({ itemid: String(paper.id), collectionid: "4", libraryid: "5" });
  assert.deepEqual(told(fourth), [GROUP, paper.id, [], ["Findings"]]);
  assert.deepEqual([opened.length, said], [4, []]);
});

test("a new note asked to have no parent has none", async () => {
  const paper = await make("journalArticle");
  const [note] = await createnote({ itemid: String(paper.id) }, null, ["Findings"], true);
  assert.deepEqual(told(note), [MINE, false, [3], ["Findings"]]);
});

test("a new note in the column of what has no tag has none, whatever the column is called", async () => {
  const paper = await make("journalArticle");
  for (const [set, column, tags] of [
    [undefined, "Untagged", []],
    ["Sans titre", "Sans titre", []],
    ["Sans titre", "Untagged", ["Untagged"]],
  ]) {
    label = set;
    const [note] = await createnote({ itemid: String(paper.id), column });
    assert.deepEqual(told(note), [MINE, paper.id, [], tags]);
  }
});

test("a new note that cannot be saved is told, and nothing is opened", async () => {
  const paper = await make("journalArticle");
  refusal = "The disk is full.";
  assert.deepEqual(await createnote({ itemid: String(paper.id) }), []);
  assert.deepEqual([said, opened], [["The note could not be saved.\n\nThe disk is full."], []]);
});

/** The dialog that "Edit annotation comment" opens. */
function edit(annotationid) {
  let dialog;
  const data = { annotationid, annotationcomment: "", callback: (value) => void (dialog = value) };
  NoteActions.editannotationcomment({ data }, {});
  return dialog;
}
/** Saves a comment as its editor does. */
async function savecomment(annotationid, html) {
  await edit(annotationid).children.props.save(html);
}
const notsaved = "The comment could not be saved. What you typed is still in the editor.\n\n";

test("a comment is saved as it is given, an empty one too", async () => {
  const highlight = await make("annotation", { annotationComment: "Before" });
  for (const text of ["One\n\n<b>[[Title]]</b>\nTwo\n", ""]) {
    await savecomment(highlight.id, text);
    assert.equal(highlight.savedComment, text);
  }
  assert.deepEqual([reloads, said], [2, []]);
});

test("a comment that cannot be saved is told and stays as it was, and the next Save stores it", async () => {
  // Zotero puts it back by itself, or not
  for (recovers of [true, false]) {
    said = [];
    reloads = 0;
    const highlight = await make("annotation", { annotationComment: "Before" });
    const { save } = edit(highlight.id).children.props;
    refusal = "The disk is full.";
    assert.equal(await save("After"), false);
    assert.deepEqual([highlight.annotationComment, highlight.savedComment, reloads], ["Before", "Before", 0]);
    refusal = "";
    assert.equal(await save("After"), true);
    assert.deepEqual([highlight.savedComment, reloads, said], ["After", 1, [`${notsaved}The disk is full.`]]);
  }
  said = [];
  await savecomment(999, "After");
  assert.deepEqual(said, [`${notsaved}The highlight is no longer in Zotero.`]);
});

test("a save that stores nothing and says nothing is done again, then told", async () => {
  const highlight = await make("annotation", { annotationComment: "Before" });
  forgets = 1;
  await savecomment(highlight.id, "After");
  assert.deepEqual([highlight.savedComment, reloads, said], ["After", 1, []]);
  forgets = 2;
  await savecomment(highlight.id, "Later");
  assert.deepEqual([highlight.savedComment, highlight.annotationComment, reloads], ["After", "After", 1]);
  assert.deepEqual(said, [`${notsaved}Zotero did not store the comment.`]);
});

test("the editor opens on the comment Zotero holds, not on the one the table was drawn with", async () => {
  const highlight = await make("annotation", { annotationComment: "Mine, and an answer" });
  assert.equal(edit(highlight.id).children.props.html, "Mine, and an answer");
});

test("the editor opens on an answer's comment, and the table is loaded again once it is closed", () => {
  const closed = () => {};
  let dialog = { isOpen: false };
  NoteActions.editanswer(7, "Mine\n\nAnswer", (change) => void (dialog = change(dialog)), closed);
  const { html, notice, ...props } = dialog.children.props;
  assert.deepEqual([dialog.isOpen, html, notice, props.closed], [true, "Mine\n\nAnswer", undefined, closed]);
});

test("an editor open already keeps what is typed in it, and its Save keeps the answer that came meanwhile", async () => {
  const mine = await make("annotation", { annotationComment: "Mine" });
  const other = await make("annotation", { annotationComment: "Other" });
  for (const [answered, notice] of [
    [other, "An answer was added to the comment of another highlight."],
    [mine, "An answer was added to this comment meanwhile. Save keeps it."],
  ]) {
    await savecomment(mine.id, "Mine");
    const closed = () => {};
    let dialog = edit(mine.id);
    const { children } = dialog;
    answered.annotationComment += "\n\nAnswer";
    await answered.saveTx();
    NoteActions.editanswer(answered.id, answered.savedComment, (change) => void (dialog = change(dialog)), closed);
    assert.deepEqual(dialog.children, { ...children, props: { ...children.props, notice, closed } });
    await dialog.children.props.save("Typed\n");
    assert.equal(mine.savedComment, answered === mine ? "Typed\n\nAnswer" : "Typed\n");
  }
  assert.equal(other.savedComment, "Other\n\nAnswer");
});

test("Show annotation: the place of the page in the PDF, not the page printed in the paper", async () => {
  const positions = {
    FIRST: '{"pageIndex":0,"rects":[]}',
    SECOND: '{"pageIndex":1,"rects":[]}',
    EPUB: '{"type":"FragmentSelector"}',
  };
  const done = [];
  const Zotero_Tabs = { selectedID: "table", select: (id) => void done.push(`tab ${id}`) };
  Object.assign(globalThis.Zotero, {
    log: () => {},
    Reader: { _readers: [{ itemID: 71, tabID: "tab71" }] },
    Promise: { delay: async () => void done.push("settled") },
    FileHandlers: { open: async (file, { location }) => void done.push([file.id, location]) },
  });
  const { getMainWindow } = globalThis.Zotero;
  globalThis.Zotero.getMainWindow = () => ({ ...getMainWindow(), Zotero_Tabs });
  globalThis.Zotero.Items.getByLibraryAndKey = (library, key) =>
    library === MINE && positions[key] ? { annotationPosition: positions[key] } : false;
  items.set(70, { id: 70, libraryID: MINE });
  items.set(71, { id: 71, libraryID: MINE });
  const show = (attachmentid, annotationkey) =>
    NoteActions.showannotation({ data: { attachmentid, annotationkey, annotationpage: "143" } }, {});
  try {
    for (const key of ["FIRST", "SECOND", "EPUB", "GONE"]) await show(70, key);
    assert.deepEqual(done.splice(0), [
      [70, { annotationID: "FIRST", pageIndex: 0 }],
      [70, { annotationID: "SECOND", pageIndex: 1 }],
      [70, { annotationID: "EPUB" }],
      [70, { annotationID: "GONE" }],
    ]);
    // Already open in a tab: that tab is in front, and its panel settled, before the highlight is asked for
    await show(71, "SECOND");
    assert.deepEqual(done.splice(0), ["tab tab71", "settled", [71, { annotationID: "SECOND", pageIndex: 1 }]]);
    globalThis.Zotero.FileHandlers.open = async () => {
      throw new Error("no file");
    };
    await show(70, "FIRST");
    assert.deepEqual(said, ["The highlight could not be shown.\n\nno file"]);
  } finally {
    globalThis.Zotero.getMainWindow = getMainWindow;
  }
});
