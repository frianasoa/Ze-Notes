// The settings' own files (prefs.js, parts/my-ais.*) and the real engine behind them, for the tests of this folder and of
// Translation. The page is stood in for by as much of a browser's as these files use; so are Zotero's preferences, its
// key store, Ze-Notes' database and `fetch`.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const SETTINGS = "../../../../app/chrome/content/xhtml/preferences/";
export const file = (name) => readFileSync(here(SETTINGS + name), "utf8");

const stubs = {
  Database: "export default { DB: { queryAsync: (...query) => globalThis.__query(...query) } };",
  AiNotes: "export default {};",
  PromptFormat: "export default {};",
  Reload: "export default {};",
  Translation: "export default {};",
  Utils: "export default {};",
  changes: "export default {};",
  Comments: "export const changecomment = (id, change) => void globalThis.__comments.push(change(''));",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Ai } from "./Core/Ai";
      export { default as ZPrefs } from "./Core/ZPrefs";
      export { default as Crypto } from "./Core/Crypto";
      export { default as Config } from "./Config";
      export { readingAis, whyAbsent } from "./Core/Reading/ai";
      export { whyfailed } from "./Core/Actions/AiPrompt";
      export { catalogue } from "./Core/Bridge/commands";
      export { default as ReaderMenu } from "./Components/ContextMenu/ReaderMenu";`,
    resolveDir: here("../../.."),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "error",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const filter = new RegExp(`/(${Object.keys(stubs).join("|")})$`);
        b.onResolve({ filter }, ({ path }) => ({ path: path.split("/").at(-1), namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const code = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;

export const PREFIX = "custom-ai-settings/";
export const KEY = "trial-0123456789-invented";

/** What is stored, and what fails: one of SELECT, INSERT, DELETE. */
export const world = { prefs: new Map(), database: new Map(), failing: "" };

/** The words of the database's own errors, which no message may repeat. */
export const FAILURE = "database is locked";

globalThis.__comments = [];
globalThis.__query = async (sql, [key, value]) => {
  const verb = sql.split(" ")[0];
  if (world.failing === verb) throw new Error(`${FAILURE} [PARAMS: ${key}, ${value}]`);
  if (verb === "INSERT") world.database.set(key, value);
  if (verb === "DELETE") world.database.delete(key);
  if (verb !== "SELECT") return [];
  const wanted = key.replaceAll("%", "").toLowerCase();
  const matches = (k) => (sql.includes("LIKE") ? k.toLowerCase().includes(wanted) : k === key);
  return [...world.database].filter(([k]) => matches(k)).map(([k, v]) => ({ key: k, value: v }));
};

const full = (key) => `extensions.zenotes.v1.${key}`;
globalThis.Zotero = {
  Prefs: {
    get: (key) => world.prefs.get(key),
    set: (key, value) => void world.prefs.set(key, value),
    clear: (key) => void world.prefs.delete(key),
  },
  log() {},
  logError() {},
  // Runs a Custom AI's "Format", as Zotero's own does
  Translate: {
    SandboxManager: class {
      sandbox = {};
      eval = (text) => void new Function(text.replace("this.sandbox", "this")).call(this.sandbox);
    },
  },
};
/** Protects for this computer, and reads only what it protected itself. */
export const computer = (name = "mine") => ({
  available: true,
  encrypt: async (text) => `oskv1:${name}:${Buffer.from(text).toString("base64")}`,
  decrypt: async (value) => {
    const [, owner, text] = value.split(":");
    if (owner !== name) throw new Error("not readable");
    return Buffer.from(text, "base64").toString();
  },
});

export const engine = await import(code);
const { ZPrefs, Crypto, Config } = engine;
/** A setting of Ze-Notes as it is stored; undefined when it is not. */
export const pref = (key) => world.prefs.get(full(key));
export const setpref = (key, value) => void world.prefs.set(full(key), value);
/** A key in the form of older versions. */
export const older = (text) => Crypto.encrypt(text, Config.znkey);
export const setkey = (service, key = KEY) => setpref(`${service}-api-key`, older(key));
export const getkey = (service) => ZPrefs.getb(`${service}-api-key`);
/** Saves an AI as another version would have, whole. */
export const saved = (name, data) =>
  world.database.set(PREFIX + name, typeof data === "string" ? data : JSON.stringify({ name, ...data }));
export const read = (name) => JSON.parse(world.database.get(PREFIX + name) ?? "null");

/** Waits until this is true, with no time of its own. */
export async function until(test, what = "something that never came") {
  for (let turn = 0; turn < 2000; turn++) {
    if (await test()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`Waited for ${what}`);
}
/** Long enough for all that is asked without a service to be done. */
export async function settle() {
  for (let turn = 0; turn < 60; turn++) await new Promise((resolve) => setImmediate(resolve));
}

class Text {
  parentNode = null;
  constructor(text) {
    this.textContent = text;
  }
}

export class Element {
  constructor(tag, page) {
    Object.assign(this, { tag, page, parentNode: null, nodes: [], attributes: {}, listeners: {}, style: {} });
    Object.assign(this, { dataset: {}, checked: false, disabled: false, hidden: false, text: "", chosen: null });
    this.classList = {
      has: (name) => this.className.split(/\s+/).includes(name),
      contains: (name) => this.classList.has(name),
      toggle: (name, on) => {
        const others = this.className.split(/\s+/).filter((one) => one && one !== name);
        this.className = [...others, ...(on ? [name] : [])].join(" ");
      },
    };
  }
  get children() {
    return this.nodes.filter((node) => node instanceof Element);
  }
  get firstChild() {
    return this.nodes[0] ?? null;
  }
  get nextSibling() {
    const { nodes } = this.parentNode;
    return nodes[nodes.indexOf(this) + 1] ?? null;
  }
  get textContent() {
    return this.nodes.map((node) => node.textContent).join("");
  }
  set textContent(text) {
    for (const node of this.nodes) node.parentNode = null;
    this.nodes = [];
    this.chosen = null;
    if (text !== "") this.appendChild(new Text(String(text)));
  }
  // As in the settings, whose page is XML: a lone & or < is an error.
  set innerHTML(text) {
    if (/[&<]/.test(text)) throw new SyntaxError("An invalid or illegal string was specified");
    this.textContent = text;
  }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  insertBefore(node, next) {
    node.remove?.();
    const at = next ? this.nodes.indexOf(next) : this.nodes.length;
    if (at < 0) throw new Error("not a child");
    this.nodes.splice(at, 0, node);
    node.parentNode = this;
    // A list shows its first entry when none is chosen.
    if (this.tag === "select") this.chosen ??= node;
    return node;
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.nodes = this.parentNode.nodes.filter((node) => node !== this);
    this.parentNode = null;
  }
  get options() {
    return this.all((one) => one.tag === "option");
  }
  // A list only takes a value that one of its entries has; else it shows none.
  get value() {
    return this.tag === "select" ? (this.chosen?.text ?? "") : this.text;
  }
  set value(value) {
    if (this.tag === "select") this.chosen = this.options.find((option) => option.value === value) ?? null;
    else this.text = String(value);
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (["id", "title", "type", "placeholder"].includes(name)) this[name] = value;
    if (name === "class") this.className = value;
    if (name.startsWith("data-")) this.dataset[name.slice(5)] = value;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  addEventListener(kind, listener) {
    (this.listeners[kind] ??= []).push(listener);
  }
  fire(kind) {
    for (const listener of this.listeners[kind] ?? []) listener({ target: this, currentTarget: this });
  }
  focus() {
    this.page.focused = this;
  }
  /** What was typed in it is told once it is left. */
  blur() {
    this.page.focused = null;
    if (this.typing) this.fire("change");
    this.typing = false;
  }
  contains(element) {
    return element === this || this.all((one) => one === element).length > 0;
  }
  click() {
    if (this.disabled || this.page.isoff(this)) throw new Error("It cannot be clicked");
    if (this.type === "checkbox") {
      this.checked = !this.checked;
      this.fire("change");
    }
    this.fire("click");
    if (this.attributes.onclick) this.page.run(this.attributes.onclick);
  }
  all(test) {
    return this.children.flatMap((child) => [...(test(child) ? [child] : []), ...child.all(test)]);
  }
  /** A few selectors: "a, b", "#id", "tr[data-field]", "[data-key=name]". */
  querySelectorAll(selector) {
    const tests = selector.split(",").map((one) => {
      const [, tag, id, classname, name, value] =
        /^\s*([\w-]*)(?:#([\w-]+))?(?:\.([\w-]+))?(?:\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\])?\s*$/.exec(one);
      return (e) =>
        (!tag || e.tag === tag) &&
        (!id || e.id === id) &&
        (!classname || e.classList.has(classname)) &&
        (!name || (value === undefined ? name in e.attributes : e.attributes[name] === value));
    });
    return this.all((e) => tests.some((test) => test(e)));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}
Object.assign(Element.prototype, { className: "", title: "", type: "", placeholder: "", id: "" });

/** Puts a part of the settings in the page. Fails when it is no XML. */
export function parse(xml, root, page) {
  const open = [root];
  const plain = (text) => text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  for (const [, comment, end, tag, given, single, text] of xml.matchAll(
    /(<!--[^]*?-->)|<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/g,
  )) {
    if (comment) continue;
    if (text !== undefined) {
      open.at(-1).appendChild(new Text(plain(text)));
    } else if (end) {
      const closed = open.pop();
      if (closed.name !== tag) throw new Error(`</${tag}> closes <${closed.name}>`);
    } else {
      const element = new Element(tag.replace("html:", ""), page);
      element.name = tag;
      for (const [, name, value] of given.matchAll(/([\w:-]+)="([^"]*)"/g)) element.setAttribute(name, plain(value));
      open.at(-1).appendChild(element);
      if (!single) open.push(element);
    }
  }
  if (open.length !== 1) throw new Error(`<${open.at(-1).name}> is not closed`);
}

/** Opens the settings: "My AIs", and the choice of the AI that corrects the OCR. */
export async function settings() {
  const page = { focused: null, said: [], asked: [], agreed: false, listeners: [], launched: [] };
  const body = new Element("body", page);
  for (const part of ["my-ais", "tesseract"]) parse(file(`parts/${part}.xhtml`), body, page);
  const search = new Element("search", page);
  search.id = "prefs-search";
  body.appendChild(search);

  const { Ai } = engine;
  const Core = { Ai, ZPrefs };
  const window = vm.createContext({
    document: {
      createElement: (tag) => new Element(tag, page),
      getElementById: (id) => body.querySelector(`#${id}`),
      querySelector: (selector) => body.querySelector(selector),
      querySelectorAll: (selector) => body.querySelectorAll(selector),
      get activeElement() {
        return page.focused;
      },
    },
    Services: { startup: { shuttingDown: false } },
    closed: false,
    addEventListener: (kind, listener) => void page.listeners.push([kind, listener]),
    removeEventListener(kind, listener) {
      page.listeners = page.listeners.filter(([one, other]) => one !== kind || other !== listener);
    },
    // As a shortcut or a program closes it: refused by any listener, it stays.
    close: () => void (page.request("DOMWindowClose") && (window.closed = true)),
    Zotero: { AppBase: { Engine: { Core } }, log() {}, launchURL: (url) => void page.launched.push(url) },
    setTimeout() {},
    alert: (message) => void page.said.push(message),
    confirm: (message) => {
      page.asked.push(message);
      return page.agreed;
    },
  });
  window.window = window;
  vm.runInContext(file("prefs.js"), window);
  vm.runInContext(file("parts/my-ais.js"), window);
  const mine = window.ZeNotes_MyAis;

  Object.assign(page, {
    window,
    mine,
    body,
    search,
    run: (text) => vm.runInContext(text, window),
    /** Loads the script again in the same window. */
    reload: () => vm.runInContext(file("parts/my-ais.js"), window),
    at: (name) => mine.at(name),
    /** Hidden, or in something that is. */
    isoff(element) {
      for (let one = element; one; one = one.parentNode) if (one.classList.has("my-ais-off")) return true;
      return false;
    },
    /** The names of the fields that the form shows; none when it is closed. */
    fields: () =>
      mine
        .at("form")
        .querySelectorAll("tr[data-field]")
        .filter((row) => !page.isoff(row))
        .map((row) => row.dataset.field),
    /** A line as it is shown: its name, service, model and state. */
    line(name) {
      const cells = [...mine.rows.values()].find((one) => one.name.textContent === name);
      return cells && ["name", "service", "model", "state"].map((cell) => cells[cell].textContent);
    },
    names: () =>
      page
        .at("lines")
        .children.filter((row) => row.id !== "my-ais-opened")
        .map((row) => row.children[0].textContent),
    cells: (name) => [...mine.rows.values()].find((one) => one.name.textContent === name),
    /** Presses the button of a line, and waits for what it does. */
    async press(name, button) {
      page.cells(name)[button].click();
      await settle();
    },
    async click(name) {
      page.at(name).click();
      await settle();
    },
    /** Types in a field without leaving it, or, with `leave`, as the person does before going to another. */
    type(name, value, leave = true) {
      const input = page.at(name);
      if (page.isoff(input)) throw new Error(`${name} is not shown`);
      input.value = value;
      input.fire("input");
      if (leave) input.fire("change");
      else [input.typing, page.focused] = [true, input];
      return settle();
    },
    /** Whether the window may close when this event asks for it. */
    request(kind) {
      let refused = false;
      for (const [one, listener] of [...page.listeners]) {
        if (one === kind) listener({ type: kind, preventDefault: () => (refused = true) });
      }
      return !refused;
    },
    /** Closes the window with its own button. */
    async leave() {
      if (page.request("close")) window.closed = true;
      await settle();
      return window.closed;
    },
    async find(words) {
      search.value = words;
      search.fire("command");
      await settle();
    },
    /** What is shown of the list of models. */
    models: () => ({
      text: page.at("model-state").textContent,
      more: page.at("model-state").title,
      entries: page.at("model").options.map((option) => option.textContent),
      chosen: page.at("model").value,
    }),
    ocr: () => {
      const select = body.querySelector("[data-key=tesseract-correction-ai-model]");
      return { shown: select.chosen?.textContent, entries: select.options.map((option) => option.textContent) };
    },
  });
  await mine.init();
  await window.ZeNotes_Preferences.inittesseractcorrectionaimodel();
  return page;
}

/** Nothing stored, and the computer's key store as it is on most. */
export function clear() {
  world.prefs.clear();
  world.database.clear();
  world.failing = "";
  globalThis.__comments.length = 0;
  globalThis.Zotero.OSKeyStore = computer();
}
