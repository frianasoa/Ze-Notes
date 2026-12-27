// An AI answer is kept whatever happens: where it goes, and what is done when Zotero cannot save it.
//   node --test src/Core/Ai/test/
// Zotero is stood in for, with the refusals that lost answers; it is tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const MINE = 1;
const GROUP = 5;
let items;
let collections;
let failing;
let nextID;
let said;
let copied;
let opened;
let edited;

/** An item whose changes are kept only once saved, and that refuses what Zotero refuses. */
class Item {
  constructor(type) {
    Object.assign(this, { itemType: type, libraryID: null, html: "", tags: [], collections: [], parentID: false });
  }
  isRegularItem = () => !["note", "attachment"].includes(this.itemType);
  setNote = (html) => void (this.html = html);
  getNote = () => this.html;
  setField = (name, value) => void (this[name] = value);
  addTag = (tag) => void this.tags.push(tag);
  addToCollection(id) {
    if (!collections.has(Number(id))) throw new Error(`Invalid collection '${id}'`);
    this.collections.push(Number(id));
  }
  state() {
    const { html, tags, collections, annotationComment } = this;
    return structuredClone({ html, tags, collections, annotationComment });
  }
  reload = async () => void Object.assign(this, structuredClone(this.saved));
  async saveTx() {
    await new Promise((r) => setTimeout(r, 1));
    if (failing-- > 0) {
      // As in Zotero
      if (this.itemType === "annotation") await this.reload();
      throw new Error("The disk is full.");
    }
    this.libraryID ??= MINE;
    if (this.parentID) {
      const parent = items.get(Number(this.parentID));
      if (parent === this) throw new Error("Item cannot be set as parent of itself");
      if (parent?.libraryID !== this.libraryID) throw new Error("Parent item not found");
      if (!parent.isRegularItem()) throw new Error("Parent item must be a regular item");
    }
    this.id ??= nextID++;
    this.saved = this.state();
    items.set(this.id, this);
    return this.id;
  }
}

const mainWindow = {
  alert: (text) => void said.push(text),
  confirm: (text) => (said.push(text), mainWindow.yes),
  yes: true,
};
// The library that cleans a comment asks for modules of node.
globalThis.require = createRequire(import.meta.url);
globalThis.Zotero = {
  Item,
  Prefs: { get: () => undefined },
  DB: { valueQueryAsync: async (_, [id]) => items.get(id).saved.annotationComment ?? false },
  Items: { get: (id) => items.get(Number(id)) ?? false, getAsync: async (id) => items.get(Number(id)) },
  Collections: { get: (id) => collections.get(id) ?? false },
  Libraries: { userLibraryID: MINE, get: (id) => ({ name: id === MINE ? "My Library" : "A group" }) },
  Search: class {
    addCondition(name, _, value) {
      if (name === "collectionID") this.collection = Number(value);
    }
    setScope = (scope) => void (this.collection = scope.collection);
    // As the database has it: only what was saved
    search = async () =>
      [...items.values()]
        .filter((i) => i.itemType === "document" && i.saved.collections.includes(this.collection))
        .map((i) => i.id);
  },
  Utilities: { Internal: { copyTextToClipboard: (text) => void copied.push(text) } },
  getMainWindow: () => mainWindow,
  log: () => {},
  logError: () => {},
};

const customai = (globalThis.__custom = {});
const stubs = {
  "../TablePrefs": `export default { get: async (_, __, d) => d, set: async () => {} };`,
  "./TablePrefs": `export default { get: async (_, __, d) => d, set: async () => {} };`,
  "../Actions/NoteActions": `export default { editanswer: (...a) => globalThis.__edit(...a) };`,
  "../Exporter/PromptFormat": `export default { data: async () => ({}) };`,
  "../Ai/CustomAI": `export default globalThis.__custom;`,
  "./Reload": `export default { reload() {} };`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export { default as AiNotes } from "./AiNotes"; export { default as AiPrompt } from "../Actions/AiPrompt";`,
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
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { AiNotes, AiPrompt } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
globalThis.__edit = (id, comment, show, reload) =>
  void edited.push({ id, comment, stored: items.get(id).saved.annotationComment, show, reload });
AiNotes.editnote = (_, note, __, discardable = true) => void opened.push([note.id, discardable, Boolean(note.saved)]);

async function make(type, fields = {}) {
  const item = Object.assign(new Item(type), { libraryID: MINE }, fields);
  await item.saveTx();
  return item;
}
const answer = "[[AI output on this cell]]<br/>\nYes.";
/** Asks for an answer to be kept, and gives the notes there are since. */
async function keep(target, celldata, data = {}) {
  const before = new Set(items.keys());
  await AiNotes.create(
    { data: { target, ...data } },
    { collectionid: "3", libraryid: MINE, column: "Findings", ...celldata },
    answer,
    () => {},
  );
  return [...items.values()].filter((i) => i.itemType === "note" && !before.has(i.id));
}
const told = (note) => [note.libraryID, note.parentID, note.collections, note.tags];

let paper;
beforeEach(async () => {
  items = new Map();
  collections = new Map([
    [3, { id: 3, libraryID: MINE, name: "Thesis" }],
    [4, { id: 4, libraryID: GROUP, name: "Shared" }],
  ]);
  failing = 0;
  nextID = 100;
  said = [];
  copied = [];
  opened = [];
  edited = [];
  mainWindow.yes = true;
  paper = await make("journalArticle", { collections: [3] });
});

test("an answer on a paper goes under it, and is opened once saved", async () => {
  const [cell] = await keep("cell", { itemid: String(paper.id) });
  assert.deepEqual(told(cell), [MINE, paper.id, [], ["Findings"]]);
  assert.equal(cell.html, answer);
  const [row] = await keep("row", { itemid: paper.id });
  assert.deepEqual(told(row), [MINE, paper.id, [], ["[AI row notes]"]]);
  assert.deepEqual([opened, said], [[cell, row].map((n) => [n.id, true, true]), []]);
});

test("a PDF or a note by itself cannot have notes: the answer stands beside it", async () => {
  for (const type of ["attachment", "note"]) {
    const alone = await make(type, { collections: [3] });
    const [cell] = await keep("cell", { itemid: alone.id });
    assert.deepEqual(told(cell), [MINE, false, [3], ["Findings"]]);
    const [row] = await keep("row", { itemid: alone.id, collectionid: "library-1" });
    assert.deepEqual(told(row), [MINE, false, [], ["[AI row notes]"]]);
  }
  assert.deepEqual([opened.length, said], [4, []]);
});

test("an answer on a note is added to it, and the note stays where it is", async () => {
  const alone = await make("note", { html: "Mine", collections: [3] });
  const child = await make("note", { html: "Mine", parentID: paper.id });
  for (const [note, itemid] of [
    [alone, alone.id],
    [child, paper.id],
  ]) {
    assert.deepEqual(await keep("note", { itemid }, { noteid: note.id }), []);
    assert.equal(note.saved.html, `Mine<br/><br/>\n\n${answer}`);
  }
  assert.deepEqual([alone.parentID, child.parentID], [false, paper.id]);
  // Not to be discarded: the person's own note would go too.
  assert.deepEqual([opened.map(([, discardable]) => discardable), said], [[false, false], []]);
});

test("answers on the table and a column of a whole library stand by themselves in it", async () => {
  for (const [collectionid, libraryid, library] of [
    ["library-1", MINE, MINE],
    ["group-5", undefined, GROUP],
  ]) {
    const [table] = await keep("table", { collectionid, libraryid });
    assert.deepEqual(told(table), [library, false, [], ["[AI table notes]"]]);
    const [column] = await keep("column", { collectionid, libraryid });
    assert.deepEqual(told(column), [library, false, [], ["Findings"]]);
  }
  assert.deepEqual(said, []);
});

test("in the column of what has no tag, an answer is given none", async () => {
  const untagged = { column: "Untagged" };
  const [cell] = await keep("cell", { ...untagged, itemid: paper.id });
  assert.deepEqual(told(cell), [MINE, paper.id, [], []]);
  const [column] = await keep("column", untagged);
  assert.deepEqual(column.tags, []);
  const mine = await make("note", { html: "Mine", collections: [3] });
  await keep("note", { ...untagged, itemid: mine.id }, { noteid: mine.id });
  assert.deepEqual([mine.saved.tags, mine.saved.html], [[], `Mine<br/><br/>\n\n${answer}`]);
  assert.deepEqual(said, []);
});

test("in a group everything stays in the group", async () => {
  const shared = await make("book", { libraryID: GROUP, collections: [4] });
  const inGroup = { collectionid: "4", libraryid: GROUP };
  const [cell] = await keep("cell", { ...inGroup, itemid: shared.id });
  assert.deepEqual(told(cell), [GROUP, shared.id, [], ["Findings"]]);
  const [table] = await keep("table", inGroup);
  assert.deepEqual(told(table), [GROUP, false, [4], ["[AI table notes]"]]);
  const [column] = await keep("column", inGroup);
  assert.equal(items.get(column.parentID).libraryID, GROUP);
  assert.deepEqual(said, []);
});

test("the row of column answers is saved in its collection, and used again", async () => {
  const [first] = await keep("column", {});
  const [second] = await keep("column", { column: "Method" });
  const row = items.get(first.parentID);
  assert.deepEqual([row.title, row.saved.collections], ["[Ai column notes]", [3]]);
  assert.equal(second.parentID, row.id);
});

test("when it cannot be saved where it belongs, it is kept by itself, and the person is told", async () => {
  failing = 1;
  const [note] = await keep("cell", { itemid: paper.id });
  assert.deepEqual([...told(note), note.html], [MINE, false, [3], [], answer]);
  assert.match(said[0], /kept as a note by itself in “Thesis”\.\n\nThe disk is full\.$/);
  assert.deepEqual([said.length, opened], [1, [[note.id, true, true]]]);
});

test("a note that could not be added to is as it was, and the answer is apart", async () => {
  const mine = await make("note", { html: "Mine", collections: [3], tags: ["Method"] });
  failing = 1;
  const [note] = await keep("note", { itemid: mine.id }, { noteid: mine.id });
  assert.deepEqual([mine.html, mine.tags, note.html], ["Mine", ["Method"], answer]);
  // This one is only the answer.
  assert.deepEqual(opened, [[note.id, true, true]]);
});

test("when nothing can be saved, the answer can be copied, and nothing is opened", async () => {
  for (const yes of [true, false]) {
    failing = 2;
    mainWindow.yes = yes;
    assert.deepEqual(await keep("table", {}), []);
  }
  assert.match(said[0], /could not be saved in Zotero\. Copy it, to paste it somewhere else\?\n\nThe disk is full\.$/);
  assert.deepEqual([copied, opened, said.length], [[answer], [], 2]);
});

test("a collection deleted meanwhile, or a comment that is gone, does not lose it either", async () => {
  collections.get(3).deleted = true;
  const [table] = await keep("table", {});
  assert.deepEqual(told(table), [MINE, false, [], ["[AI table notes]"]]);
  const [note] = await keep("comment", { target: { closest: () => null } });
  assert.deepEqual([note.html, said.length], [answer, 1]);
});

/** Asks for an answer on a highlight, from its place in the page; gives the notes made. */
async function answered(highlight, target, { data = { context: { setCommonDialogState() {} } }, page, callback } = {}) {
  const before = new Set(items.keys());
  const place = { dataset: { annotationid: String(highlight.id) } };
  const element = { closest: () => place, ownerDocument: page ?? { defaultView: {} } };
  const celldata = { collectionid: "3", libraryid: MINE, column: "Findings", itemid: paper.id, target: element };
  const contents = `[[AI output on this ${target}]]<br/>\nYes & <i>no</i>: 1 < 2.`;
  await AiNotes.create({ data: { target, ...data } }, celldata, contents, callback ?? (() => {}));
  return [...items.values()].filter((i) => !before.has(i.id));
}
const added = (target) => `[[AI output on this ${target}]]\n\nYes &amp; <i>no</i>: 1 &lt; 2.`;

test("an answer on a highlight is in its comment before the editor opens", async () => {
  // Signs that the editor would write in another way: the person's own comment stays as it is
  const own = "Mine: 1 < 2 & <u>so</u> on\n\n<b>[[Title]]</b>\nTwo";
  for (const target of ["quote", "comment", "commentpart"]) {
    const highlight = await make("annotation", { annotationComment: own });
    assert.deepEqual(await answered(highlight, target), []);
    const { id, comment, stored } = edited.at(-1);
    assert.deepEqual([id, comment, stored], [highlight.id, `${own}\n\n${added(target)}`, comment]);
  }
  assert.deepEqual([edited.length, opened, said], [3, [], []]);
});

test("in an empty comment there is only the answer", async () => {
  for (const annotationComment of [null, ""]) {
    const highlight = await make("annotation", { annotationComment });
    await answered(highlight, "quote");
    assert.equal(highlight.saved.annotationComment, added("quote"));
  }
});

test("two answers at once on a highlight are both kept, also when the first cannot be saved there", async () => {
  const highlight = await make("annotation", { annotationComment: "Mine" });
  await Promise.all([answered(highlight, "quote"), answered(highlight, "comment")]);
  assert.equal(highlight.saved.annotationComment, `Mine\n\n${added("quote")}\n\n${added("comment")}`);

  const second = await make("annotation", { annotationComment: "Mine" });
  failing = 1;
  await Promise.all([answered(second, "quote"), answered(second, "comment")]);
  assert.equal(second.saved.annotationComment, `Mine\n\n${added("comment")}`);
  assert.deepEqual([opened.length, said.length], [1, 1]);
});

test("an answer that cannot be saved in the comment is kept as a note, and the comment is as it was", async () => {
  const highlight = await make("annotation", { annotationComment: "Mine" });
  failing = 1;
  const [note] = await answered(highlight, "quote");
  assert.match(note.html, /^\[\[AI output on this quote\]\]/);
  assert.deepEqual([highlight.annotationComment, highlight.saved.annotationComment, edited], ["Mine", "Mine", []]);
  assert.match(said[0], /kept as a note by itself in “Thesis”\.\n\nThe disk is full\.$/);
  failing = 2;
  assert.deepEqual(await answered(highlight, "quote"), []);
  assert.deepEqual([copied.length, highlight.saved.annotationComment], [1, "Mine"]);
});

test("an answer that has no editor to open in is saved all the same", async () => {
  const highlight = await make("annotation", { annotationComment: "Mine" });
  // The table was closed or loaded again: nothing is done to the page that is there now
  await answered(highlight, "quote", { page: { defaultView: null }, callback: () => assert.fail("loaded again") });
  assert.deepEqual(said, ["The answer is saved in the highlight's comment. Reload the table to see it."]);
  let reloads = 0;
  await answered(highlight, "comment", { data: {}, callback: () => void reloads++ });
  assert.deepEqual([edited, reloads], [[], 1]);
  assert.equal(highlight.saved.annotationComment, `Mine\n\n${added("quote")}\n\n${added("comment")}`);
});

test("the table stays busy until the answer is kept", async () => {
  const states = [];
  const done = new Promise((resolve) => {
    const context = {
      setLoadingMessage() {},
      setIsLoading: (busy) => {
        states.push([busy, opened.length]);
        if (!busy) resolve();
      },
    };
    const celldata = {
      collectionid: "3",
      libraryid: MINE,
      column: "Findings",
      itemid: paper.id,
      target: { closest: () => ({}) },
    };
    AiPrompt.runstandard({ prompt: async () => "Yes." }, { data: { target: "cell", context } }, celldata);
  });
  await done;
  assert.deepEqual(states, [
    [true, 0],
    [false, 1],
  ]);
});

test("a discarded answer goes to the trash, and one that cannot is told", async () => {
  const [note] = await keep("cell", { itemid: paper.id });
  const trashed = [];
  let refusal;
  Zotero.Items.erase = async () => assert.fail("erased for good");
  Zotero.Items.trashTx = async (ids) => {
    if (refusal) throw new Error(refusal);
    trashed.push(...ids);
  };
  const asked = [];
  // The answer's own window: closed by the time Zotero has answered.
  const win = {
    confirm: (text) => (asked.push(text), win.yes),
    alert: () => assert.fail("said in a window that is closed"),
  };
  const discard = () => new Promise((done) => AiNotes.deletenote(win, String(note.id), done));

  win.yes = false;
  await discard();
  assert.deepEqual([trashed, said], [[], []]);
  win.yes = true;
  await discard();
  assert.deepEqual([trashed, said], [[note.id], []]);
  assert.match(asked[0], /discard this result\? It will be moved to the trash\.$/);

  refusal = "Item 5/ABCD2345 is not editable";
  await discard();
  assert.deepEqual(trashed, [note.id]);
  assert.match(
    said[0],
    /could not be moved to the trash\. It is still in your library\.\n\nItem 5\/ABCD2345 is not edi/,
  );
});

/** Asks an AI from a menu, which answers this: gives the HTML of the note, or the highlight's comment. */
async function replied(target, reply, { custom = false, itemid = paper.id, element = {}, ...data } = {}) {
  const context = { setLoadingMessage() {}, setIsLoading() {} };
  const celldata = { collectionid: "3", libraryid: MINE, column: "Findings", itemid };
  celldata.target = { closest: () => ({ dataset: {} }), ...element };
  const before = new Set(items.keys());
  const item = { data: { target, context, ...data } };
  if (custom) {
    customai.prompt = async () => reply;
    await AiPrompt.runcustom(item, celldata);
  } else await AiPrompt.runstandard({ prompt: async () => reply }, item, celldata);
  return [...items.values()].find((i) => i.itemType === "note" && !before.has(i.id))?.html;
}

test("in a note, the Markdown of an answer is made into small headings, bold and lists", async () => {
  const reply = [
    "# Rakoto (2008)\n## Study\n**Method:** 34 teachers [3], p < 0.05 & more\n- one\n- two\n\n[[Remark]]\nSee CO<sub>2</sub>.",
  ];
  const html =
    "<h3>Rakoto (2008)</h3><h4>Study</h4><p><strong>Method:</strong> 34 teachers [3], p &lt; 0.05 &amp; more</p>" +
    "<ul><li>one</li><li>two</li></ul><p>[[Remark]]<br />See CO<sub>2</sub>.</p>";
  assert.equal(await replied("row", reply), `[[AI output on this row]]<br/>\n${html}`);
  assert.equal(await replied("cell", reply, { custom: true }), `[[AI output on this cell]]<br/>${html}`);
});

test("an answer that is HTML already is kept as it is, and code shows what is in it", async () => {
  const reply = "<p>Yes, <b>all</b> of them.</p>\n<ul><li>one</li></ul>";
  assert.equal(await replied("cell", [reply]), `[[AI output on this cell]]<br/>\n${reply}`);
  const code = await replied("cell", ["Write `<b>x</b>`, not <script>alert(1)</script>."]);
  const shown = "<p>Write <code>&lt;b&gt;x&lt;/b&gt;</code>, not &lt;script&gt;alert(1)&lt;/script&gt;.</p>";
  assert.equal(code, `[[AI output on this cell]]<br/>\n${shown}`);
});

test("the texts of an answer in several are apart, with no comma between", async () => {
  assert.equal(await replied("cell", ["One.", "Two."]), "[[AI output on this cell]]<br/>\n<p>One.</p><p>Two.</p>");
});

test("a highlight's comment is only text: the answer stays there as it was written", async () => {
  const mark = await make("annotation", { annotationComment: "Mine." });
  const closest = () => ({ dataset: { annotationid: mark.id } });
  await replied("quote", ["**Yes**\n- one"], { element: { closest } });
  assert.equal(mark.saved.annotationComment, "Mine.\n\n[[AI output on this quote]]\n\n**Yes**\n- one");
});

test("an answer to be copied is as the AI wrote it", async () => {
  failing = 9;
  await replied("cell", ["**Yes**"]);
  assert.deepEqual(copied, ["**Yes**"]);
});
