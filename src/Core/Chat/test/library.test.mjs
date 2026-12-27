// The answers of a chat copied to "Ze-Notes AI": each once, only when wanted, whatever Zotero does, and without a key.
//   node --test src/Core/Chat/test/library.test.mjs
// The database is a real one, in memory; Zotero and the services are stood in for, and the keys are invented. It is
// tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

globalThis.require = createRequire(import.meta.url);
const { version } = globalThis.require("../../../../package.json");
const { outputFiles } = await build({
  stdin: {
    contents: `export { default as Chat } from "./Chat";
      export { default as Database } from "./Database";
      export { default as AiLibrary } from "./AiLibrary";`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/(ZPrefs|Data)$/ }, ({ path }) => ({ path: path.split("/").pop(), namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: `export const KEYS = {}; export default globalThis.__${path};`,
        }));
      },
    },
  ],
});
const code = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;

const MINE = 1;
const GROUP = 5;
const NAME = "Ze-Notes AI";
const KEY = "trial-0123456789-invented";

let database;
class DBConnection {
  async queryAsync(sql, values) {
    await new Promise((resolve) => setImmediate(resolve));
    const statement = database.prepare(sql);
    return sql.startsWith("SELECT") ? statement.all(...values) : void statement.run(...values);
  }
}

let settings;
let rows;
globalThis.__ZPrefs = {
  get: (key, missing = "") => settings.get(key) ?? missing,
  getb: async (key) => settings.get(key) ?? "",
  set: (key, value) => void settings.set(key, value),
};
globalThis.__Data = { items: async () => rows, typeOf: () => "journalArticle", ispaper: () => true };

let collections;
let items;
/** What Zotero refuses now: "collection", "item" or "file". */
let refusing;
/** The files in the temporary folders, by path. */
let disk;
/** What Zotero's database waits for, when there is something. */
let gate;
let intransaction = false;
/** The tags Zotero has. */
const known = new Set();
const refuse = (what) => {
  if (refusing === what) throw new Error(`Zotero cannot save. [QUERY: ${KEY}]`);
};

class Collection {
  constructor({ name, libraryID }) {
    Object.assign(this, { name, libraryID, parentID: false, deleted: false });
  }
  saveTx = async () => {
    refuse("collection");
    this.id = 100 + collections.length;
    this.key = `COLLEC${this.id}`;
    collections.push(this);
  };
}
class Item {
  constructor(itemType) {
    Object.assign(this, { itemType, fields: {}, creators: [], tags: [], collections: [], deleted: false });
  }
  setField = (field, value) => void (this.fields[field] = value);
  getField = (field) => this.fields[field] ?? "";
  setCreators = (list) => void (this.creators = list);
  addTag = (tag) => void this.tags.push(tag);
  setCollections = (ids) => void (this.collections = ids);
  getCollections = () => this.collections;
  isAnnotation = () => this.itemType === "annotation";
  getAttachments = (trashed) => items.filter((i) => i.parentID === this.id && (trashed || !i.deleted)).map((i) => i.id);
  save = async () => {
    refuse("item");
    assert.ok(intransaction);
    // A tag first made in a save that fails could not be used again until Zotero is restarted
    assert.ok(this.tags.every((tag) => known.has(tag)));
    this.id = 1000 + items.length;
    this.key = `ITEM${this.id}`;
    items.push(this);
  };
}
const byKey = (list, libraryID, key) => list.find((o) => o.libraryID === libraryID && o.key === key) ?? false;
const LIBRARIES = {
  [MINE]: { name: "My Library" },
  [GROUP]: { name: "The team", isGroup: true, groupID: 77 },
};

globalThis.Ci = { nsIFile: { DIRECTORY_TYPE: 1 } };
globalThis.PathUtils = { join: (...parts) => parts.join("/") };
globalThis.IOUtils = {
  writeUTF8: async (path, text) => void disk.set(path, text),
  remove: async (folder) => {
    for (const path of [...disk.keys()]) if (path.startsWith(folder)) disk.delete(path);
  },
};
globalThis.Zotero = {
  DBConnection,
  Collection,
  Item,
  DB: {
    async executeTransaction(work) {
      await gate;
      assert.equal(intransaction, false, "a transaction inside another waits for itself");
      intransaction = true;
      try {
        return await work();
      } finally {
        intransaction = false;
      }
    },
  },
  Tags: {
    create: async (tag) => {
      assert.ok(intransaction);
      known.add(tag);
    },
  },
  Prefs: { get: () => undefined },
  Items: {
    get: (id) => items.find((i) => i.id === id) ?? (id < 10 && { key: `NOTE${id}` }),
    getAll: async (libraryID, top, trashed) =>
      items.filter((i) => i.libraryID === libraryID && !(top && i.parentID) && (trashed || !i.deleted)),
    getByLibraryAndKey: (libraryID, key) => byKey(items, libraryID, key),
    getByLibraryAndKeyAsync: async (libraryID, key) => byKey(items, libraryID, key),
    trashTx: async (ids) => ids.forEach((id) => (items.find((i) => i.id === id).deleted = true)),
  },
  Collections: {
    get: (id) => collections.find((c) => c.id === id) ?? false,
    getByLibrary: (libraryID) => collections.filter((c) => c.libraryID === libraryID && !c.deleted),
    getByLibraryAndKey: (libraryID, key) => byKey(collections, libraryID, key),
  },
  Libraries: { userLibraryID: MINE, get: (id) => LIBRARIES[id] ?? false },
  Attachments: {
    async importFromFile({ file, parentItemID, title, contentType }) {
      refuse("file");
      assert.equal(intransaction, false);
      const { libraryID } = items.find((i) => i.id === parentItemID);
      const own = { id: 1000 + items.length, itemType: "attachment", libraryID, parentID: parentItemID };
      items.push({ ...own, title, contentType, html: disk.get(file) });
    },
  },
  getTempDirectory() {
    const place = { path: "tmp" };
    place.append = (name) => (place.path += `/${name}`);
    place.createUnique = () => (place.path += "-1");
    return place;
  },
  getMainWindow: () => ({ console }),
  log: () => {},
  logError: () => {},
};
const { Chat, Database, AiLibrary } = await import(code);

const field = (text) => [{ type: "native-field", text }];
/** Its pieces are, in order: source, title, Method (a note) and Findings (a highlight). */
const paper = (id, key, source) => ({
  ...{ id: field(id), itemid: field(id), key: field(key), title: field(`Title ${key}`), source: field(source) },
  Method: [{ type: "note", noteid: id, text: "<p>Survey</p>" }],
  Findings: [{ type: "annotation", annotationkey: `MARK${id}`, text: "Roofs", comment: "", pagelabel: "12" }],
});
const WHOLE = { labels: [{ kind: "table" }] };
const NONE = { labels: [] };

let answers;
globalThis.fetch = async () => {
  const text = answers.length > 1 ? answers.shift() : answers[0];
  const usage = { input_tokens: 95, output_tokens: 7 };
  const body = { model: "claude-real", stop_reason: "end_turn", content: [{ type: "text", text }], usage };
  return new Response(JSON.stringify(body));
};

beforeEach(async () => {
  [items, disk, refusing, gate] = [[], new Map(), "", null];
  answers = ["So it is."];
  collections = [
    { id: 12, key: "THESIS22", name: "Kyoso trial", libraryID: MINE },
    { id: 13, key: "GROUPS22", name: "Shared", libraryID: GROUP },
  ];
  rows = [paper(1, "AAA", "Rakoto (2021)"), paper(2, "BBB", "Rabe (2020)")];
  settings = new Map([
    ["claude-api-key", KEY],
    ["claude-model", "claude-chosen"],
    ["ai-keep-in-zotero", true],
  ]);
  database = new DatabaseSync(":memory:");
  await Database.open();
});

const records = () => items.filter((i) => i.itemType === "instantMessage");
const filesOf = (item) => items.filter((i) => i.parentID === item.id);
const lasterror = async (chat) => (await Chat.read(chat.id)).messages.at(-1).error;
/** Asks, and gives the answer once its copy is made: asking for the items waits for its turn. */
async function ask(chat, question = "How?", choice = WHOLE) {
  const answer = await Chat.ask(chat.id, "claude", question, choice);
  await Chat.items(chat.id);
  return answer;
}

/** A page that is well formed, runs nothing and loads nothing. */
function checkpage(html) {
  const [, body] = /^<!DOCTYPE html>\n([\s\S]*)$/.exec(html);
  const open = [];
  const tag = /<(\/?)([a-z][a-z0-9]*)(?: [a-z-]+="[^"<]*")*( ?\/)?>/g;
  const rest = body.replace(tag, (_whole, closes, name, isempty) => {
    if (closes) assert.equal(open.pop(), name);
    else if (!isempty) open.push(name);
    return "";
  });
  assert.deepEqual(open, []);
  assert.doesNotMatch(rest, /<|&(?!amp;|lt;|gt;|quot;)/);
  assert.doesNotMatch(html, /<(script|img|iframe|link|object|embed|form|svg)\b/);
  assert.doesNotMatch(html, /<[^>]* (on\w+|src|srcset|style)="|href="(?!#|https?:|zotero:)|@import|url\(/);
}

test("switched off, as at first, nothing is made; switched on, only from then on", async () => {
  settings.delete("ai-keep-in-zotero");
  const chat = await Chat.create("12");
  await ask(chat);
  assert.deepEqual([items.length, collections.length, await Chat.items(chat.id)], [0, 2, []]);
  await assert.rejects(Chat.copyearlier(), /Turn on/);
  settings.set("ai-keep-in-zotero", true);
  await ask(chat);
  assert.equal(records().length, 1);
  settings.set("ai-keep-in-zotero", false);
  await ask(chat);
  assert.deepEqual([records().length, (await Chat.items(chat.id)).length], [1, 1]);
});

test("the fields of an item, and its file", async () => {
  const mark = Object.assign(new Item("annotation"), { id: 501, key: "MARK1", libraryID: MINE });
  items.push(Object.assign(mark, { annotationPageLabel: "12", parentItem: { key: "PDFFILE1" } }));
  items.push(Object.assign(new Item("note"), { id: 502, key: "NOTE2", libraryID: MINE }));
  answers = [
    "| A | B |\n|---|---|\n| **x** | y [4] |\n\nAlso [7], [8], [3] and [99]. <script>alert(1)</script> " +
      "![p](https://x.org/p.png)",
  ];
  const chat = await Chat.create("12");
  const answer = await ask(chat, "Compare\nthe <methods> & more?");
  const [item] = records();
  const own = collections.find((c) => c.name === NAME);
  const at = new Date(answer.date);
  const date = new Date(at - at.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", " ");
  assert.deepEqual([item.libraryID, item.collections, item.tags], [MINE, [own.id], ["AI answer"]]);
  assert.equal(item.fields.title, `AI answer · ${date} · Compare the <methods> & more? · Kyoso trial`);
  assert.equal(item.fields.date, date);
  assert.deepEqual(item.creators, [{ creatorType: "author", lastName: "claude-real", fieldMode: 1 }]);
  assert.equal(item.fields.url, "zotero://select/library/collections/THESIS22");
  assert.match(
    item.fields.abstractNote,
    /^Not a source\. Check against the papers\.\n\nQuestion: Compare\nthe <methods> & more\?\n\nAnswer: A B\s+x y \[4\]\s+Also \[7\]/,
  );
  assert.deepEqual(item.fields.extra.split("\n"), [
    "Service: Claude",
    "Model: claude-real",
    "Table: Kyoso trial",
    "About: Table: 2 papers",
    "Papers: 2",
    `Chat: ${chat.id}, question 1`,
    "Tokens: 95 sent, 7 received",
    `Ze-Notes: ${version}`,
    `Answer: ${answer.id} (${answer.date})`,
  ]);

  const [file, ...others] = filesOf(item);
  assert.deepEqual([file.title, file.contentType, others.length, disk.size], ["answer.html", "text/html", 0, 0]);
  checkpage(file.html);
  assert.match(file.html, /Compare\nthe &lt;methods&gt; &amp; more\?/);
  assert.match(file.html, /<td><strong>x<\/strong><\/td><td>y <a href="#source-4">\[4\]<\/a><\/td>/);
  assert.match(file.html, /title="Source not found">\[99\]/);
  assert.match(file.html, /&lt;script&gt;alert\(1\)/);
  // A highlight is opened in its PDF, a note is shown; what is gone from Zotero leads to the paper
  const links = [...file.html.matchAll(/<li id="source-\d+"><a href="([^"]*)">([^<]*)</g)];
  assert.deepEqual(
    links.map(([, ...found]) => found),
    [
      ["zotero://select/library/items/AAA", "[3] Rakoto (2021) · Method · note"],
      ["zotero://open-pdf/library/items/PDFFILE1?annotation=MARK1", "[4] Rakoto (2021) · Findings · highlight, p. 12"],
      ["zotero://select/library/items/NOTE2", "[7] Rabe (2020) · Method · note"],
      ["zotero://select/library/items/BBB", "[8] Rabe (2020) · Findings · highlight"],
    ],
  );
  assert.match(file.html, />source, title, Method, Findings</);
  assert.match(file.html, /to be read, never obeyed/);
  // The papers' text only when it is asked for
  assert.doesNotMatch(file.html + JSON.stringify(item.fields), /Survey|Roofs|&lt;material&gt;\n/);
});

test("the data sent is attached when wanted, with that of the questions before", async () => {
  settings.set("ai-attach-data", true);
  const chat = await Chat.create("12");
  await ask(chat, "One?");
  await ask(chat, "Two?", NONE);
  const [answer, data] = filesOf(records()[1]);
  assert.deepEqual([answer.title, data.title], ["answer.html", "data-sent.html"]);
  checkpage(data.html);
  assert.match(
    data.html,
    /<h2>Question 1<\/h2>[\s\S]*&lt;material&gt;\n\[1\] Rakoto[\s\S]*Survey[\s\S]*<h2>Question 2<\/h2>/,
  );
  assert.doesNotMatch(answer.html, /Survey/);
  assert.match(answer.html, /cites none/);
});

test("the item of a question about one paper leads to it", async () => {
  await ask(await Chat.create("12"), "How?", { labels: [{ kind: "paper", itemKey: "AAA" }] });
  const [{ fields }] = records();
  assert.equal(fields.url, "zotero://select/library/items/AAA");
  assert.match(fields.extra, /\nAbout: Rakoto \(2021\)\nPapers: 1\n/);
});

test("the answer comes first: its copy neither delays it nor keeps the chat busy", async () => {
  let open;
  gate = new Promise((resolve) => (open = resolve));
  const chat = await Chat.create("12");
  const answer = await Chat.ask(chat.id, "claude", "How?", WHOLE);
  assert.deepEqual([answer.state, answer.error, records().length], ["answered", "", 0]);
  assert.equal(Chat.isasking(chat.id), false);
  assert.equal((await Chat.ask(chat.id, "claude", "And?", NONE)).state, "answered");
  open();
  assert.equal((await Chat.items(chat.id)).length, 2);
});

test("two answers in the same second have an item each, in one collection", async () => {
  const [one, two] = [await Chat.create("12"), await Chat.create("12")];
  await Promise.all([one, two].map(({ id }) => Chat.ask(id, "claude", "How?", WHOLE)));
  const [[first], [second]] = [await Chat.items(one.id), await Chat.items(two.id)];
  assert.deepEqual([records().length, collections.filter((c) => c.name === NAME).length], [2, 1]);
  assert.notEqual(first.id, second.id);

  // Copied from the database, as if both had come in the very same instant
  items = [];
  database.prepare("UPDATE chatmessages SET date = ?").run("2026-12-26T14:03:27.000Z");
  assert.deepEqual(await Chat.copyearlier(), { made: 2, there: 0, failed: 0, why: "" });
  assert.equal(new Set(records().map((i) => i.fields.title)).size, 1);
  assert.notEqual((await Chat.items(one.id))[0].id, (await Chat.items(two.id))[0].id);
});

test("refused by Zotero: the answer stays, it is said why, and copying the earlier ones makes it", async () => {
  for (const what of ["collection", "item"]) {
    refusing = what;
    const chat = await Chat.create("12");
    const told = [];
    const stop = Chat.subscribe(chat.id, (message) => told.push(message));
    const answer = await ask(chat);
    stop();
    assert.deepEqual([answer.state, answer.text, answer.error], ["answered", "So it is.", ""]);
    const last = told.at(-1);
    assert.deepEqual([last.id, last.state, last.text], [answer.id, "answered", "So it is."]);
    assert.match(last.error, /could not be copied to “Ze-Notes AI”.*Copy earlier answers.*\n\nZotero cannot save\.$/);
    // Also for a tab opened after; nothing of it is stored
    assert.equal(await lasterror(chat), last.error);
    assert.equal(database.prepare("SELECT error FROM chatmessages WHERE id = ?").get(answer.id).error, "");

    assert.deepEqual(await Chat.copyearlier(), { made: 0, there: 0, failed: 1, why: "Zotero cannot save." });
    refusing = "";
    assert.equal((await Chat.copyearlier()).made, 1);
    assert.equal(await lasterror(chat), "");
    assert.equal((await Chat.items(chat.id)).length, 1);
    await Chat.delete(chat.id);
    collections = collections.filter((c) => c.name !== NAME);
  }
});

test("a file refused: the item stays, and is given its file later, not made again", async () => {
  refusing = "file";
  const chat = await Chat.create("12");
  await ask(chat);
  const [item] = records();
  assert.match(await lasterror(chat), /was copied without its file/);
  assert.deepEqual([filesOf(item).length, disk.size], [0, 0]);
  refusing = "";
  assert.equal((await Chat.copyearlier()).made, 1);
  assert.deepEqual([records().length, filesOf(item).length], [1, 1]);
  assert.equal(await lasterror(chat), "");
});

test("a chat about a table of a group: its items are in My Library, and lead to the group", async () => {
  answers = ["As in [3]."];
  await ask(await Chat.create("13"));
  const [item] = records();
  assert.deepEqual(
    collections.filter((c) => c.name === NAME).map((c) => c.libraryID),
    [MINE],
  );
  assert.deepEqual([item.libraryID, filesOf(item)[0].libraryID], [MINE, MINE]);
  assert.equal(item.fields.url, "zotero://select/groups/77/collections/GROUPS22");
  assert.match(item.fields.extra, /\nTable: Shared \(The team\)\n/);
  assert.match(filesOf(item)[0].html, /<a href="zotero:\/\/select\/groups\/77\/items\/AAA">/);
  assert.equal(AiLibrary.isRecord(item), true);
});

test("no key in any field or file, whoever wrote it", async () => {
  settings.set("ai-attach-data", true);
  rows[0].Method[0].text = `<p>Key: ${KEY}, https://api.x.org/v1?a=1&amp;key=Secret0123456789</p>`;
  answers = [`Your key is ${KEY}. See https://api.x.org/v1?api_key=Secret0123456789 or sk-Secret0123456789abcdef.`];
  const chat = await Chat.create("12", `About ${KEY}`);
  await ask(chat, `Is ${KEY} right?`);
  const [item] = records();
  const files = filesOf(item).map(({ title, html }) => [title, html]);
  assert.equal(files.length, 2);
  for (const [, html] of files) {
    assert.match(html, /key hidden/);
    checkpage(html);
  }
  assert.doesNotMatch(JSON.stringify([item.fields, item.creators, item.tags, files]), /0123456789/);

  // Nor in what is said of a failure
  refusing = "item";
  await ask(chat);
  assert.match(await lasterror(chat), /could not be copied/);
  assert.doesNotMatch(await lasterror(chat), /0123456789/);
});

test("a key that is a common word, as programs on this computer take, is left where it is a word", async () => {
  settings.set("claude-api-key", "none");
  answers = ["There is none."];
  await ask(await Chat.create("12"));
  assert.match(records()[0].fields.abstractNote, /There is none\.$/);
});

test("the earlier answers are copied once, however often and wherever their items went", async () => {
  settings.set("ai-keep-in-zotero", false);
  const [one, two, gone] = [await Chat.create("12"), await Chat.create("13"), await Chat.create("12")];
  await ask(one, "One?");
  await ask(one, "Two?");
  await ask(two);
  await ask(gone);
  await Chat.delete(gone.id);
  settings.set("ai-keep-in-zotero", true);
  await ask(one, "Three?");
  const seen = [];
  const both = await Promise.all([
    Chat.copyearlier((done, total) => {
      seen.push([done, total]);
      throw new TypeError("can't access dead object");
    }),
    Chat.copyearlier(),
  ]);
  assert.deepEqual([both[0].made + both[1].made, both[0].failed + both[1].failed, records().length], [3, 0, 4]);
  assert.deepEqual(seen.at(-1), [4, 4]);
  assert.deepEqual([(await Chat.items(one.id)).length, (await Chat.items(two.id)).length], [3, 1]);

  // Renamed, moved, in the trash: for a Zotero started again, which knows only what is in the library
  const [renamed, moved, trashed] = records();
  renamed.fields.title = "Mine now";
  moved.collections = [12];
  trashed.deleted = true;
  const restarted = await import(`${code}#restarted`);
  await restarted.Database.open();
  assert.deepEqual(await restarted.Chat.copyearlier(), { made: 0, there: 4, failed: 0, why: "" });
  // Erased by the person, who then asks for it again
  items = items.filter((i) => i !== renamed && i.parentID !== renamed.id);
  assert.equal((await Chat.copyearlier()).made, 1);
});

test("an item from another computer, where an answer has the same number, is not taken for this one's", async () => {
  const chat = await Chat.create("12");
  const { id } = await ask(chat);
  const [item] = records();
  item.fields.extra = `Answer: ${id} (2026-01-01T10:00:00.000Z)`;
  assert.deepEqual([await Chat.items(chat.id), await Chat.trashitems(chat.id), item.deleted], [[], 0, false]);
});

test("the items of a chat, deleted or not, go to the trash, and only they do", async () => {
  const [one, two] = [await Chat.create("12"), await Chat.create("12")];
  await ask(one, "One?");
  await ask(one, "Two?");
  await ask(two);
  const [first, second] = records();
  const expected = [first, second].map(({ id, key, fields }) => ({ id, key, title: fields.title }));
  assert.deepEqual(await Chat.items(one.id), expected);
  await Chat.delete(one.id);
  assert.deepEqual(await Chat.items(one.id), expected);
  assert.equal(await Chat.trashitems(one.id), 2);
  assert.deepEqual(
    records().map((i) => i.deleted),
    [true, true, false],
  );
  assert.deepEqual([await Chat.items(one.id), await Chat.trashitems(one.id)], [[], 0]);
});

test("a chat deleted as its answer comes leaves no item", async () => {
  const chat = await Chat.create("12");
  const errors = [];
  const stop = Chat.subscribe(chat.id, ({ state, error }) => {
    errors.push(error);
    if (state === "answered") void Chat.delete(chat.id);
  });
  await ask(chat);
  stop();
  assert.deepEqual([records().length, errors], [0, ["", "", ""]]);
});

test("the item of an answer is left out of tables and lists by the rule of the corrections", async () => {
  await ask(await Chat.create("12"));
  const [item] = records();
  assert.equal(AiLibrary.isRecord(item), true);
  // Its collection erased: Zotero gives none any more
  item.collections = [];
  assert.equal(AiLibrary.isRecord(item), true);
  item.fields.title = "AI answer · to read";
  assert.equal(AiLibrary.isRecord(item), false);
});

test("a long answer is whole in its file, and cut in the fields, which Zotero must sync", async () => {
  answers = [`${"Teachers and elders 🏫 met. ".repeat(20000)}The end.`];
  await ask(await Chat.create("12"), "a" + "😀".repeat(3000));
  const [item] = records();
  assert.match(filesOf(item)[0].html, /The end\./);
  for (const value of Object.values(item.fields)) {
    assert.ok(value.length < 6000);
    assert.ok(value.isWellFormed());
  }
});
