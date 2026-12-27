// What the tests of the chat panel need: a table and its panel as they are, drawn by React on a page made for the tests,
// over a real database in memory. Zotero and the services are stood in for, and the keys are invented.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What `test` gives once it gives something; fails when it never does. */
export async function until(test, what = test) {
  for (const end = Date.now() + 5000; Date.now() < end; await wait(2)) {
    const found = await test();
    if (found) return found;
  }
  assert.fail(`Waited in vain: ${what}`);
}

// ---- The page: more of it than the other tests need ----

const PageNode = newPage().root.constructor;
const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const STEP = /([ >]*)([\w-]*)((?:\.[\w-]+|#[\w-]+|:first-child|\[[\w-]+(?:~?="(?:[^"\\]|\\.)*")?\])+|(?<=[\w-]))/y;

/** The steps of a selector, last first: its element, and how it is under the one before. */
function stepsOf(selector) {
  const steps = [];
  for (STEP.lastIndex = 0; STEP.lastIndex < selector.length; ) {
    const [, how, tag, more] = STEP.exec(selector) ?? assert.fail(`Not a selector the tests read: ${selector}`);
    const tests = [...more.matchAll(/\.([\w-]+)|#([\w-]+)|(:first-child)|\[([\w-]+)(~?)(?:="((?:[^"\\]|\\.)*)")?\]/g)];
    steps.unshift({ how: how.trim() || " ", tag, tests });
  }
  return steps;
}
const has = (node, { tag, tests }) =>
  node.nodeType === 1 &&
  (!tag || node.localName === tag) &&
  tests.every(([, name, id, first, attribute, among, value]) => {
    if (name) return node.classes.includes(name);
    if (id) return node.attributes.id === id;
    if (first) return node.parentNode.childNodes[0] === node;
    const is = node.attributes[attribute];
    if (is === undefined || value === undefined) return is !== undefined;
    const wanted = JSON.parse(`"${value}"`);
    return among ? String(is).split(" ").includes(wanted) : String(is) === wanted;
  });
function matches(node, [step, ...others]) {
  if (!step) return true;
  if (!has(node, step)) return false;
  if (others.length === 0) return true;
  for (let up = node.parentNode; up; up = step.how === ">" ? null : up.parentNode) if (matches(up, others)) return true;
  return false;
}

/** An element, then all it is in. */
const upfrom = (node) => (node ? [node, ...upfrom(node.parentNode)] : []);

Object.defineProperties(PageNode.prototype, {
  classes: {
    get() {
      return String(this.attributes.class ?? "").split(/\s+/);
    },
  },
  parentElement: {
    get() {
      return this.parentNode?.nodeType === 1 ? this.parentNode : null;
    },
  },
  options: {
    get() {
      return this.all("option");
    },
  },
  dataset: {
    get() {
      const { attributes } = this;
      const names = () => Object.keys(attributes).filter((name) => name.startsWith("data-"));
      return new Proxy(
        {},
        {
          get: (_, name) => (typeof name === "string" ? attributes[`data-${kebab(name)}`]?.toString() : undefined),
          set: (_, name, value) => ((attributes[`data-${kebab(name)}`] = String(value)), true),
          ownKeys: () => names().map((name) => camel(name.slice(5))),
          getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
        },
      );
    },
  },
});
Object.assign(PageNode.prototype, {
  getAttribute(name) {
    return this.attributes[name]?.toString() ?? null;
  },
  hasAttribute(name) {
    return name in this.attributes;
  },
  matches(selector) {
    return selector.split(/,\s*/).some((one) => matches(this, stepsOf(one.trim())));
  },
  closest(selector) {
    return upfrom(this).find((node) => node.nodeType === 1 && node.matches(selector)) ?? null;
  },
  querySelectorAll(selector) {
    const all = (node) => node.childNodes.flatMap((e) => [e, ...all(e)]);
    return all(this).filter((e) => e.nodeType === 1 && e.matches(selector));
  },
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  },
  /** Drawn, unless it or what it is in is hidden. */
  getClientRects() {
    return upfrom(this).some((node) => node.style?.display === "none") ? [] : [{}];
  },
  getBoundingClientRect: () => ({ left: 10, right: 60, top: 10, bottom: 30, width: 50, height: 20 }),
  scrollIntoView(how) {
    this.ownerDocument.defaultView.sought.push(this);
    this.sought = how.block;
  },
  animate(frames) {
    this.flash = frames[0];
  },
  scrollTo() {},
  focus() {
    this.ownerDocument.defaultView.focused = this;
  },
  setPointerCapture() {},
});

/** An element with all it holds, and how each part of it is. */
export const drawn = (node) =>
  node.nodeType === 1
    ? { is: node.localName, ...node.attributes, style: JSON.stringify(node.style), holds: node.childNodes.map(drawn) }
    : node.nodeValue;

/** The page of a table, in the frame of its tab. */
function pageIn(frame) {
  const page = newPage(frame);
  const { document } = page;
  Object.assign(page, { sought: [], focused: null, selection: null, setTimeout, clearTimeout });
  page.MutationObserver = class {
    observe() {}
    disconnect() {}
  };
  page.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  page.getSelection = () => page.selection;
  // Known to React: else it looks for what was typed by other means
  document.oninput = null;
  page.location.reload = () => void page.reloads++;
  page.removeEventListener = (type, act) => {
    const at = page.heard.findIndex(([one, other]) => one === type && other === act);
    if (at >= 0) page.heard.splice(at, 1);
  };
  delete document.querySelector;
  document.getElementById = (id) => document.querySelectorAll(`#${id}`)[0] ?? null;
  document.body.appendChild(document.createElement("header"));
  const main = document.body.appendChild(document.createElement("main"));
  page.root = main.appendChild(document.createElement("div"));
  page.root.setAttribute("id", "main-contents");

  /** Done by the person: heard from there up to the page, then the window. */
  page.does = (type, target, more = {}) => {
    assert.ok(target, `Nothing to ${type}`);
    const event = { type, target, bubbles: true, button: 0, timeStamp: Date.now(), defaultPrevented: false, ...more };
    event.preventDefault = () => void (event.defaultPrevented = true);
    event.stopPropagation = () => void (event.cancelBubble = true);
    for (let node = target; node && !event.cancelBubble; node = node.parentNode) {
      for (const [heard, act] of [...node.listeners]) if (heard === type) act(event);
    }
    if (!event.cancelBubble) for (const [heard, act] of [...page.heard]) if (heard === type) act(event);
    return event;
  };
  page.clicks = (target, more) => {
    assert.ok(!target?.disabled, `Cannot be clicked: ${target?.textContent}`);
    if (target?.type === "checkbox") target.checked = !target.checked;
    page.does("mousedown", target, more);
    page.does("mouseup", target, more);
    const event = page.does("click", target, more);
    const form = target.attributes.type === "submit" && !event.defaultPrevented && target.closest("form");
    if (form) page.does("submit", form);
  };
  page.types = (target, text) => {
    // Not by `value`, which React watches to know what it wrote itself
    target.typed = text;
    page.does("input", target);
    page.does("change", target);
  };
  page.picks = (target, value) => {
    target.value = value;
    page.does("change", target);
  };
  /** A frame inside it goes: the page is told as well, about the document of the frame. */
  page.frameGoes = () => {
    for (const [type, act] of [...page.heard]) if (type === "pagehide") act({ type, target: {} });
  };
  /** A page loaded again or closed: React is not told, and what it drew is gone. */
  page.leave = () => {
    for (const [type, act] of [...page.heard]) if (type === "pagehide") act({ type, target: page.document });
    page.isleft = true;
  };
  return page;
}

// ---- The plugin ----

globalThis.require = createRequire(import.meta.url);
const ALIVE = {
  css: "export default new Proxy({}, { get: (_, name) => String(name) });",
  // What they do is another matter: here, only which was asked
  actions: "export default new Proxy({}, { get: (_, name) => (...args) => void stand.actions.push([name, ...args]) });",
  other: "export default {};",
  nothing: "export default () => null;",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Notes } from "./Components/Notes";
      export { default as Chat } from "./Core/Chat";
      export { default as Data } from "./Core/Data";
      export { default as Database } from "./Core/Database";
      export { default as TablePrefs } from "./Core/TablePrefs";
      export { default as ZPrefs } from "./Core/ZPrefs";
      export * as written from "./Components/Chat/written";`,
    resolveDir: fileURLToPath(new URL("../../..", import.meta.url)),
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
        const stub = (filter, path) => b.onResolve({ filter }, () => ({ path, namespace: "stub" }));
        stub(/\.module\.css$/, "css");
        stub(/\/Actions$/, "actions");
        stub(/\/Exporter$/, "other");
        stub(/\/(Dialog|ExportSettingDialog|WaitingTexts)$/, "nothing");
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: ALIVE[path] }));
      },
    },
  ],
});
globalThis.stand = { actions: [] };

// ---- Zotero ----

export const COLLECTION = { id: 12, key: "THESIS22", libraryID: 1, name: "Thesis", getChildCollections: () => [] };
let items;
let prefs;
let logged;
export let notes;
export let trash;
export let failing;

class ZoteroItem {
  tags = [];
  collections = [];
  constructor(type) {
    Object.assign(this, { type, id: 900 + notes.length, key: `NEWNOTE${notes.length}`, deleted: false });
  }
  isRegularItem = () => this.type !== "note";
  isAnnotation = () => false;
  setNote = (html) => void (this.html = html);
  addTag = (tag) => void this.tags.push(tag);
  addToCollection = (id) => void this.collections.push(id);
  async saveTx() {
    if (failing.note) throw new Error(failing.note);
    notes.push(this);
    items.set(this.id, this);
  }
}
let connection;
/** Once the tables are there: the page of the test before can still be reading its own. */
let ready;
class DBConnection {
  async queryAsync(sql, values = []) {
    await (sql.startsWith("CREATE") ? null : ready);
    await new Promise((resolve) => setImmediate(resolve));
    if (failing.sql?.test(sql)) throw new Error("The disk is full.");
    const statement = this.database.prepare(sql);
    return sql.startsWith("SELECT") ? statement.all(...values) : void statement.run(...values);
  }
  database = connection;
}
globalThis.DOMParser = class {
  parseFromString = (html) => {
    const body = { innerHTML: html.replace(/^<div[^>]*>|<\/div>$/g, "") };
    body.textContent = body.innerHTML.replace(/<[^>]*>/g, "");
    return { querySelectorAll: () => [], querySelector: () => body, body };
  };
};
/** The person gives this name when a file is to be saved; "" when they change their mind. */
class FilePicker {
  modeSave = 1;
  returnCancel = 1;
  file = "C:/Chats/chat.md";
  init() {}
  appendFilter() {}
  show = async () => (stand.saves ? 0 : 1);
}
globalThis.ChromeUtils = { importESModule: () => ({ FilePicker, OS: {} }) };
globalThis.IOUtils = { writeUTF8: async (path, text) => void stand.files.push([path, text]) };
globalThis.Zotero = {
  DBConnection,
  Item: ZoteroItem,
  Prefs: {
    get: (key) => prefs.get(key.replace(/^extensions\.[^.]+\.v1\./, "")),
    set: (key, value) => void prefs.set(key.replace(/^extensions\.[^.]+\.v1\./, ""), value),
  },
  getMainWindow: () => ({ console }),
  localeCompare: (a, b) => a.localeCompare(b),
  Items: {
    get: (id) => items.get(Number(id)) ?? false,
    getAll: async () => {
      if (failing.items) throw new Error(failing.items);
      return [...items.values()];
    },
    trashTx: async (ids) => {
      if (failing.trash) throw new Error(failing.trash);
      for (const id of ids) items.get(id).deleted = true;
      trash.push(...ids);
    },
    getByLibraryAndKey: (_, key) => [...items.values()].find((item) => item.key === key) ?? false,
  },
  Collections: {
    get: (id) => (Number(id) === COLLECTION.id ? COLLECTION : false),
    getByLibraryAndKey: (_, key) => (key === COLLECTION.key ? COLLECTION : false),
    getByLibrary: () => [],
  },
  Libraries: { userLibraryID: 1, get: () => ({ isGroup: false, name: "My Library" }) },
  File: { getValidFileName: (name) => name },
  Utilities: {
    randomString: () => "random",
    // There is no other clipboard here
    Internal: { copyTextToClipboard: (text) => void stand.copied.push(text) },
  },
  launchURL: (url) => void stand.launched.push(url),
  log: () => {},
  // The table listens for what changes in Zotero ("Reload")
  Notifier: { registerObserver: () => "table", unregisterObserver: () => {} },
  logError: (e) => void logged.push(String(e?.stack ?? e)),
};
const code = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;
const first = pageIn({ isConnected: true, dataset: {} });
Object.assign(globalThis, { window: first, document: first.document });
const { Notes, Chat, Data, Database, TablePrefs, ZPrefs, written } = await import(code);
export { Chat, TablePrefs, written };

// ---- The table ----

const field = (text) => [{ type: "native-field", text }];
let nextnote;
export const note = (text) => {
  const noteid = nextnote++;
  items.set(noteid, { id: noteid, key: `NOTE${noteid}`, isRegularItem: () => false, isAnnotation: () => false });
  return { type: "note", noteid, text };
};
/** A row as `Data.items` makes it, and its paper in Zotero. */
export function paper(id, source, cells = {}) {
  items.set(id, { id, key: `PAPER${id}`, libraryID: 1, isRegularItem: () => true, isAnnotation: () => false });
  const row = { id: field(id), itemid: field(id), key: field(`PAPER${id}`), source: field(source) };
  return Object.assign(Object.create(null), row, { itemtype: "journalArticle" }, cells);
}

export let rows;
/** The questions sent, and how they are answered: at once, unless a test gives a promise. */
export let asked;
let reply;
export const answerwith = (how) => void (reply = typeof how === "function" ? how : () => how);
globalThis.fetch = async (url, { body }) => {
  const { messages } = JSON.parse(body);
  asked.push(messages[messages.length - 1].content);
  const text = await reply();
  const answer = { model: "claude-real", stop_reason: "end_turn", content: [{ type: "text", text }] };
  return new Response(JSON.stringify(answer), { status: 200 });
};

/** Before each test: nothing stored, three papers with two columns, and one AI. */
export async function fresh() {
  connection = new DatabaseSync(":memory:");
  [items, notes, trash, logged, asked, failing, nextnote] = [new Map(), [], [], [], [], {}, 1000];
  COLLECTION.getChildCollections = () => [];
  Object.assign(stand, { actions: [], launched: [], files: [], copied: [], saves: true });
  prefs = new Map([
    ["claude-model", "claude-chosen"],
    ["filter", "all"],
  ]);
  await ZPrefs.setb("claude-api-key", "trial-0123456789-invented");
  answerwith("So it is [2].");
  rows = [
    paper(1, "Rakoto (2021)", { Method: [note("<p>Survey</p>")], Result: [note("<p>It worked</p>")] }),
    paper(2, "Rabe (2020)", { Method: [note("<p>Interviews</p>")] }),
    paper(3, "Solo (2019)", { Method: [note("<p>Reading</p>")], Result: [note("<p>It did not</p>")] }),
  ];
  Data.items = async () => rows.map((row) => Object.assign(Object.create(null), row));
  ready = Database.open();
  await ready;
}

/** What went wrong and was only logged: a test ends without any, unless it takes them. */
export const problems = () => logged.splice(0);

/** Opens the table in a tab, or again in the same one when its frame is given. */
export async function opentable(frame = { isConnected: true, dataset: {} }) {
  const page = pageIn(frame);
  await Notes.show(page, await Data.items(), String(COLLECTION.id), COLLECTION.name, "1");
  await until(() => page.document.querySelector("td[data-itemid]"), "the table");
  await until(() => page.document.querySelector(".opener") ?? page.document.querySelector(".panel"), "the panel");
  // Drawn again as its settings are read, until nothing changes any more
  let last = "";
  let same = 0;
  await until(() => {
    const now = JSON.stringify(drawn(page.document.querySelector(".main-table")));
    same = now === last ? same + 1 : 0;
    last = now;
    return same > 10;
  }, "the table as it stays");
  return withwords(page);
}

/** The table and the panel in the words of the tests. */
function withwords(page) {
  const { document } = page;
  const one = (selector) => document.querySelector(selector);
  const all = (selector) => document.querySelectorAll(selector);
  const says = (selector) => all(selector).map((e) => e.textContent.trim());
  const labelled = (name, within = document) =>
    within
      .querySelectorAll("button")
      .find((e) => e.getAttribute("aria-label") === name || e.textContent.trim() === name);
  const table = {
    ...{ page, one, all, says },
    button: (name) => labelled(name),
    /** Clicks on a button once it is there and can be. */
    press: async (name, more) => {
      await until(() => labelled(name) && !labelled(name).disabled, `the button "${name}"`);
      page.clicks(labelled(name), more);
    },
    title: (column) => all("th[data-column]").find((th) => th.dataset.column === column),
    cell: (id, column) =>
      all("td[data-itemid]").find((td) => td.dataset.itemid === String(id) && td.dataset.column === column),
    handle: (id, column) =>
      column
        ? table.cell(id, column).querySelector(".plus")
        : all("td[data-itemid]")
            .find((td) => td.dataset.itemid === String(id))
            .querySelector(".strip"),
    chips: () => says(".chip .name"),
    /** Waits until what is chosen is this, as the panel names it. */
    chose: async (...names) => {
      const wanted = JSON.stringify(names);
      await until(() => JSON.stringify(table.chips()) === wanted, wanted).catch(() =>
        assert.deepEqual(table.chips(), names),
      );
    },
    open: async () => {
      await table.press("Ask AI");
      await until(() => one('.panel select[aria-label="The AI that answers"]')?.options.length, "the AIs");
    },
    /** Types a question and sends it. */
    ask: async (question) => {
      await until(() => one(".composer textarea"), "the field");
      page.types(one(".composer textarea"), question);
      await table.press("Ask");
    },
    answered: (count = 1) => until(() => says(".answer .text").length === count && says(".text"), `${count} answers`),
    rightclick: async (target) => {
      if (all("li").length > 0) page.clicks(document.body);
      await until(() => all("li").length === 0, "no menu");
      page.does("contextmenu", target, { button: 2, clientX: 1, clientY: 1 });
      await until(() => all("li").length, "the menu");
    },
  };
  return table;
}

/** The item of an answer in "Ze-Notes AI", as `Core/Chat/library.ts` makes it. */
export function keepitem({ id, date }) {
  const kept = { id: 700 + id, key: `KEPT${id}`, itemType: "instantMessage", deleted: false };
  kept.getField = (name) => (name === "extra" ? `Answer: ${id} (${date})` : "AI answer");
  items.set(kept.id, kept);
  return kept.id;
}

/** A setting of the plugin, before the table is opened. */
export const setpref = (key, value) => void prefs.set(key, value);
